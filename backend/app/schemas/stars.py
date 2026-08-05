from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict


class StarBalanceResponse(BaseModel):
    balance: int


class StarTransactionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    amount: int
    type: str
    description: str | None
    created_at: datetime


class StarGrantRequest(BaseModel):
    amount: int


class CheckoutRequest(BaseModel):
    pack: str  # pack_100, pack_500, pack_1000


class CheckoutResponse(BaseModel):
    checkout_url: str | None = None
    session_id: str | None = None
    message: str | None = None
