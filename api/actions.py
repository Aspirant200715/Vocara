"""Action schema (see CLAUDE.md). Every interpreter output is validated against it."""
from typing import Annotated, Literal, Optional, Union

from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, field_validator


class _Action(BaseModel):
    model_config = ConfigDict(extra="forbid")


class OpenUrl(_Action):
    type: Literal["open_url"]
    url: str = Field(max_length=2000)

    @field_validator("url")
    @classmethod
    def http_only(cls, v: str) -> str:
        # Never emit javascript:, file:, data: and friends.
        if not v.lower().startswith(("https://", "http://")):
            raise ValueError("only http(s) URLs are allowed")
        return v


class OpenApp(_Action):
    type: Literal["open_app"]
    name: str = Field(min_length=1, max_length=64)


class Search(_Action):
    type: Literal["search"]
    query: str = Field(min_length=1, max_length=500)


class GotoSection(_Action):
    type: Literal["goto_section"]
    heading: str = Field(min_length=1, max_length=200)
    anchor: Optional[str] = Field(default=None, max_length=200)


class Click(_Action):
    type: Literal["click"]
    label: str = Field(min_length=1, max_length=100)


class ShowNumbers(_Action):
    type: Literal["show_numbers"]


class HideNumbers(_Action):
    type: Literal["hide_numbers"]


class ClickNumber(_Action):
    type: Literal["click_number"]
    n: int = Field(ge=1, le=99)


class Type(_Action):
    type: Literal["type"]
    text: str = Field(min_length=1, max_length=2000)


class Press(_Action):
    type: Literal["press"]
    keys: str = Field(min_length=1, max_length=40)
    confirmed: Optional[bool] = None  # set by the UI after the user confirms a risky combo


class Scroll(_Action):
    type: Literal["scroll"]
    direction: Literal["up", "down", "left", "right", "top", "bottom"]
    amount: int = Field(default=3, ge=1, le=50)


class Back(_Action):
    type: Literal["back"]


class Stop(_Action):
    type: Literal["stop"]


class StopListening(_Action):
    type: Literal["stop_listening"]


class Dictation(_Action):
    type: Literal["dictation"]
    on: bool


class Confirm(_Action):
    type: Literal["confirm"]


Action = Annotated[
    Union[OpenUrl, OpenApp, Search, GotoSection, Click, ShowNumbers, HideNumbers, ClickNumber,
          Type, Press, Scroll, Back, Stop, StopListening, Dictation, Confirm],
    Field(discriminator="type"),
]
_adapter = TypeAdapter(Action)


def validate_action(raw: dict) -> dict:
    """Return the canonical dict for a valid action; raise pydantic.ValidationError otherwise."""
    return _adapter.validate_python(raw).model_dump(exclude_none=True)
