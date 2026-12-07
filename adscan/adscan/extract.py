"""Claude calls: one extraction call per page, plus an optional cheap skip check.

Responses are cached on disk by (model, prompt version, image hash, hint hash), so re-runs
and test runs do not re-bill pages already read.
"""
from __future__ import annotations

import base64
import hashlib
import json
from dataclasses import dataclass, field
from pathlib import Path

import anthropic

from .prompt import PROMPT_VERSION, SKIP_CHECK, SYSTEM, page_user_text
from .schema import PageExtraction, SkipCheck

FALLBACK_BETA = "server-side-fallback-2026-07-01"


@dataclass
class Usage:
    calls: int = 0
    cached_calls: int = 0
    input_tokens: int = 0
    output_tokens: int = 0
    cache_read_input_tokens: int = 0
    cache_creation_input_tokens: int = 0
    by_model: dict[str, dict[str, int]] = field(default_factory=dict)

    def add(self, model: str, u) -> None:
        self.calls += 1
        vals = {
            "input_tokens": getattr(u, "input_tokens", 0) or 0,
            "output_tokens": getattr(u, "output_tokens", 0) or 0,
            "cache_read_input_tokens": getattr(u, "cache_read_input_tokens", 0) or 0,
            "cache_creation_input_tokens": getattr(u, "cache_creation_input_tokens", 0) or 0,
        }
        m = self.by_model.setdefault(model, {"calls": 0, **{k: 0 for k in vals}})
        m["calls"] += 1
        for k, v in vals.items():
            setattr(self, k, getattr(self, k) + v)
            m[k] += v

    def as_dict(self) -> dict:
        return {
            "model_calls": self.calls, "cached_responses_used": self.cached_calls,
            "input_tokens": self.input_tokens, "output_tokens": self.output_tokens,
            "cache_read_input_tokens": self.cache_read_input_tokens,
            "cache_creation_input_tokens": self.cache_creation_input_tokens,
            "by_model": self.by_model,
        }


class ExtractionError(RuntimeError):
    pass


class FatalError(ExtractionError):
    """Stops the whole run (no credentials, key rejected)."""


class Extractor:
    def __init__(self, extract_cfg: dict, skip_cfg: dict, cache_dir: Path, client: anthropic.Anthropic | None = None):
        self.cfg = extract_cfg
        self.skip_cfg = skip_cfg
        self.cache_dir = cache_dir
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self._client = client
        self.usage = Usage()

    @property
    def client(self) -> anthropic.Anthropic:
        if self._client is None:
            self._client = anthropic.Anthropic()  # reads ANTHROPIC_API_KEY (loaded from .env)
        return self._client

    # ---- cache -------------------------------------------------------------
    def _key(self, kind: str, model: str, *parts: bytes | str) -> Path:
        h = hashlib.sha256()
        for p in (kind, model, PROMPT_VERSION, *parts):
            h.update(p if isinstance(p, bytes) else p.encode())
            h.update(b"\0")
        return self.cache_dir / f"{kind}-{h.hexdigest()[:32]}.json"

    def _load(self, path: Path):
        if path.exists():
            self.usage.cached_calls += 1
            return json.loads(path.read_text())
        return None

    # ---- calls -------------------------------------------------------------
    def _parse(self, model: str, system, content: list, output_format, max_tokens: int, effort: str | None):
        kwargs = dict(
            model=model, max_tokens=max_tokens,
            messages=[{"role": "user", "content": content}], output_format=output_format,
        )
        if system:
            kwargs["system"] = system
        if effort:
            kwargs["output_config"] = {"effort": effort}
        fallbacks = self.cfg.get("fallbacks", "default") if model == self.cfg.get("model") else None
        try:
            if fallbacks:
                resp = self.client.beta.messages.parse(betas=[FALLBACK_BETA], fallbacks=fallbacks, **kwargs)
            else:
                resp = self.client.messages.parse(**kwargs)
        except anthropic.AuthenticationError as e:
            raise FatalError("The Claude API rejected the credentials. Check ANTHROPIC_API_KEY in .env.") from e
        except TypeError as e:
            if "authentication" in str(e).lower():
                raise FatalError("No Claude API credentials found. Run `ant auth login`, or put ANTHROPIC_API_KEY in .env.") from e
            raise
        except anthropic.RateLimitError as e:
            raise ExtractionError(f"Rate limited after SDK retries: {e}") from e
        except anthropic.BadRequestError as e:
            raise ExtractionError(f"Bad request: {e}") from e
        except anthropic.APIStatusError as e:
            raise ExtractionError(f"API error {e.status_code}: {e}") from e
        except anthropic.APIConnectionError as e:
            raise ExtractionError(f"Could not reach the Claude API: {e}") from e
        self.usage.add(resp.model or model, resp.usage)
        if resp.stop_reason == "refusal":
            raise ExtractionError("Model declined this page (refusal)")
        if resp.stop_reason == "max_tokens":
            raise ExtractionError("Response hit max_tokens; raise extract.max_tokens")
        if resp.parsed_output is None:
            raise ExtractionError("No structured output returned")
        return resp.parsed_output

    def extract_page(self, png: bytes, width: int, height: int, publication: str | None,
                     issue_date: str | None, page: int, text_hint: str) -> PageExtraction:
        model = self.cfg.get("model", "claude-opus-5-5")
        text = page_user_text(publication, issue_date, page, width, height, text_hint)
        key = self._key("extract", model, png, text)
        cached = self._load(key)
        if cached is not None:
            return PageExtraction.model_validate(cached)
        content = [
            {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": base64.b64encode(png).decode()}},
            {"type": "text", "text": text},
        ]
        system = [{"type": "text", "text": SYSTEM, "cache_control": {"type": "ephemeral"}}]
        out = self._parse(model, system, content, PageExtraction,
                          int(self.cfg.get("max_tokens", 16000)), self.cfg.get("effort", "medium"))
        key.write_text(out.model_dump_json())
        return out

    def skip_check(self, png: bytes) -> SkipCheck:
        model = self.skip_cfg.get("model", "claude-haiku-5-5")
        key = self._key("skip", model, png)
        cached = self._load(key)
        if cached is not None:
            return SkipCheck.model_validate(cached)
        content = [
            {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": base64.b64encode(png).decode()}},
            {"type": "text", "text": SKIP_CHECK},
        ]
        out = self._parse(model, None, content, SkipCheck, 4096, "low")
        key.write_text(out.model_dump_json())
        return out
