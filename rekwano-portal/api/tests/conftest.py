import os
import sys
import tempfile
from pathlib import Path

# Isolated database and model store for the test session; must be set before importing rekwano.
_tmp = Path(tempfile.mkdtemp(prefix="rekwano-test-"))
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp / 'test.db'}"
os.environ["MODEL_DIR"] = str(_tmp / "models")
os.environ["DEMO_AUTH"] = "true"
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest  # noqa: E402


@pytest.fixture(scope="session")
def seeded():
    from datetime import datetime

    from rekwano.seed import seed

    return seed(as_of=datetime(2026, 11, 27, 10, 0), days=24, verbose=False)


@pytest.fixture(scope="session")
def client(seeded):
    from fastapi.testclient import TestClient

    from rekwano.main import app

    with TestClient(app) as c:
        yield c


def token(client, user_id: str) -> dict:
    r = client.post("/api/auth/demo-login", json={"user_id": user_id})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}
