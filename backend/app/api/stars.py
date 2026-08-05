import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.stars import StarPaymentSession, StarTransactionType
from app.models.user import User
from app.schemas.stars import (
    CheckoutRequest,
    CheckoutResponse,
    StarBalanceResponse,
    StarGrantRequest,
    StarTransactionResponse,
)
from app.services.stars import credit_stars, get_balance, list_transactions

router = APIRouter(prefix="/stars", tags=["stars"])

STAR_PACKS = {
    "pack_100": 100,
    "pack_500": 500,
    "pack_1000": 1000,
}


@router.get("/balance", response_model=StarBalanceResponse)
async def balance(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    bal = await get_balance(db, current_user.id)
    return StarBalanceResponse(balance=bal)


@router.get("/transactions", response_model=list[StarTransactionResponse])
async def transactions(
    limit: int = Query(default=20, le=50),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    txs = await list_transactions(db, current_user.id, limit)
    return [StarTransactionResponse.model_validate(t) for t in txs]


@router.post("/grant", response_model=StarBalanceResponse)
async def dev_grant(
    data: StarGrantRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if not settings.debug:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Dev only")
    if data.amount <= 0 or data.amount > 10000:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid amount")
    await credit_stars(
        db,
        current_user,
        data.amount,
        StarTransactionType.ADMIN_GRANT.value,
        description="Dev grant",
    )
    return StarBalanceResponse(balance=current_user.stars_balance)


@router.post("/checkout", response_model=CheckoutResponse)
async def create_checkout(
    data: CheckoutRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stars = STAR_PACKS.get(data.pack)
    if not stars:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid pack")

    if not settings.stripe_secret_key:
        if settings.debug:
            await credit_stars(
                db,
                current_user,
                stars,
                StarTransactionType.PAYMENT_TOPUP.value,
                description=f"Dev checkout {data.pack}",
            )
            return CheckoutResponse(
                message=f"Dev mode: +{stars} Stars credited",
                checkout_url=None,
            )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Payments not configured",
        )

    import stripe

    stripe.api_key = settings.stripe_secret_key
    session = stripe.checkout.Session.create(
        mode="payment",
        line_items=[
            {
                "price_data": {
                    "currency": settings.stripe_currency,
                    "unit_amount": _pack_price_cents(data.pack),
                    "product_data": {"name": f"{stars} Messenger Stars"},
                },
                "quantity": 1,
            }
        ],
        success_url=settings.stripe_success_url,
        cancel_url=settings.stripe_cancel_url,
        metadata={"user_id": str(current_user.id), "stars": str(stars)},
    )

    payment = StarPaymentSession(
        id=uuid.uuid4(),
        user_id=current_user.id,
        external_id=session.id,
        stars_amount=stars,
        status="pending",
    )
    db.add(payment)
    await db.commit()

    return CheckoutResponse(checkout_url=session.url, session_id=session.id)


def _pack_price_cents(pack: str) -> int:
    prices = {"pack_100": 99, "pack_500": 399, "pack_1000": 699}
    return prices.get(pack, 99)


@router.post("/webhook")
async def stripe_webhook(request: Request, db: AsyncSession = Depends(get_db)):
    if not settings.stripe_webhook_secret:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE)

    import stripe

    payload = await request.body()
    sig = request.headers.get("stripe-signature", "")
    try:
        event = stripe.Webhook.construct_event(payload, sig, settings.stripe_webhook_secret)
    except Exception:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid signature")

    if event["type"] != "checkout.session.completed":
        return {"ok": True}

    session = event["data"]["object"]
    external_id = session.get("id")
    if not external_id:
        return {"ok": True}

    from sqlalchemy import select

    result = await db.execute(
        select(StarPaymentSession).where(StarPaymentSession.external_id == external_id)
    )
    payment = result.scalar_one_or_none()
    if not payment or payment.status == "completed":
        return {"ok": True}

    user = await db.get(User, payment.user_id)
    if not user:
        return {"ok": True}

    payment.status = "completed"
    await credit_stars(
        db,
        user,
        payment.stars_amount,
        StarTransactionType.PAYMENT_TOPUP.value,
        reference_id=external_id,
        description="Stripe purchase",
    )
    await db.commit()
    return {"ok": True}
