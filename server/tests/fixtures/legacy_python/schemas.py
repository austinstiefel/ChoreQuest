"""Five unchanged historical validation contracts, used only by tests."""
from pydantic import BaseModel, Field
from .models import Difficulty, Recurrence

class ChoreCreate(BaseModel):
    title: str = Field(max_length=200)
    description: str | None = None
    points: int = Field(gt=0)
    difficulty: Difficulty
    icon: str | None = None
    category_id: int
    recurrence: Recurrence
    custom_days: list[int] | None = None
    requires_photo: bool = False
    assigned_user_ids: list[int] = []

class ChoreUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    points: int | None = None
    difficulty: Difficulty | None = None
    icon: str | None = None
    category_id: int | None = None
    recurrence: Recurrence | None = None
    custom_days: list[int] | None = None
    requires_photo: bool | None = None
    assigned_user_ids: list[int] | None = None

class RewardCreate(BaseModel):
    title: str = Field(max_length=200)
    description: str | None = None
    point_cost: int = Field(gt=0)
    icon: str | None = None
    category: str | None = None
    stock: int | None = None
    auto_approve_threshold: int | None = None

class RewardUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    point_cost: int | None = None
    icon: str | None = None
    category: str | None = None
    stock: int | None = None
    auto_approve_threshold: int | None = None

class WishlistConvertRequest(BaseModel):
    point_cost: int = Field(gt=0)
