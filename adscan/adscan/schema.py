"""Structured output the model must return for each page (strict JSON schema via Pydantic)."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

RegionType = Literal["display_ad", "classified", "tender_or_notice", "vacancy", "advertorial", "editorial", "other"]
Language = Literal["English", "Setswana", "mixed"]
MentionType = Literal["subject", "quoted", "passing"]
Sentiment = Literal["positive", "neutral", "negative"]
TelcoGroup = Literal["Orange", "Mascom", "BTC"]


class PixelBox(BaseModel):
    """Absolute pixel coordinates on the page image as supplied (origin top left)."""
    x: int
    y: int
    w: int
    h: int


class TelcoMention(BaseModel):
    telco: TelcoGroup = Field(description="Parent operator: Orange, Mascom or BTC")
    names_as_printed: list[str] = Field(description="Brand or sub-brand names exactly as printed, e.g. 'Orange Money', 'MyZaka', 'Smega'")
    mention_type: MentionType = Field(description="subject: the item is mainly about this telco; quoted: a named telco person is quoted; passing: named in passing")
    sentiment: Sentiment
    sentiment_reason: str = Field(description="One line")


class Region(BaseModel):
    region_type: RegionType
    bbox: PixelBox
    advertiser: str | None = Field(description="Entity paying for the space, from logo and legal footer (full legal name where printed). Null for editorial.")
    brand: str | None = Field(description="Brand promoted (the advertiser's own brand)")
    product_or_campaign: str | None
    offer_text: str | None = Field(description="Short offer or headline claim, as printed")
    call_to_action: str | None
    language: Language | None
    telco_brands_mentioned: list[str] = Field(description="Every Orange, Mascom or BTC name printed in the region (incl. sub-brands), whoever the advertiser is")
    sponsor_logos: list[str] = Field(description="Organisations shown only as sponsors or partners inside someone else's ad, advertorial or article")
    is_publisher_house_ad: bool = Field(description="True when the newspaper is promoting itself (subscriptions, e-edition, WhatsApp channel)")
    headline: str | None = Field(description="Headline, for editorial and advertorial regions")
    byline: str | None
    telco_mentions: list[TelcoMention] = Field(description="Editorial or advertorial regions only: one entry per telco mentioned")
    spokesperson: str | None = Field(description="Named telco person quoted, if any")
    spokesperson_title: str | None
    spokesperson_telco: TelcoGroup | None = Field(description="Operator the spokesperson speaks for")
    pr_driven: bool | None = Field(description="Editorial only: reads like a press release or company-supplied story")
    pr_driven_reason: str | None
    confidence: float = Field(description="0 to 1")
    rationale: str = Field(description="One line: why this type and advertiser")


class PageExtraction(BaseModel):
    page_is_pure_news: bool = Field(description="True when the page holds only editorial content with no ads of any kind and no telco names")
    masthead_publication: str | None = Field(description="Publication name as printed in the masthead or running head")
    masthead_date: str | None = Field(description="Issue date as printed, ISO format YYYY-MM-DD if legible")
    regions: list[Region]


class SkipCheck(BaseModel):
    contains_advertising: bool = Field(description="Any ad, notice, vacancy, tender, classified, advertorial, sponsor logo or house ad on the page")
    contains_telco: bool = Field(description="Any Orange, Mascom or BTC name or logo anywhere on the page")
