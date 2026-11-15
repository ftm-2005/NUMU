
from decimal import Decimal
from threading import Lock

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field

from api import supabase_api
from api.auth_routes import current_user
from api.qse_api import get_all_stocks, get_stock_price, price_status
from simulation.simulation import (
    create_portfolio,
    buy_stock,
    sell_stock,
    get_portfolio_value,
    get_transaction_history,
)


router = APIRouter(prefix="/api")

# Demo fallback, used only while Supabase is not configured:
# one shared portfolio kept in memory.
demo_portfolio = create_portfolio()
demo_lock = Lock()


class TradeRequest(BaseModel):
    symbol: str = Field(min_length=1, max_length=12)
    quantity: int = Field(gt=0)


def portfolio_owner(authorization):
    """
    The logged-in user's id when accounts are set up (401 if not logged in).
    None while Supabase is not configured: use the shared demo portfolio.
    """
    if not supabase_api.is_configured():
        return None

    return current_user(authorization)["id"]


def portfolio_response(user_id):
    portfolio = (
        demo_portfolio
        if user_id is None
        else supabase_api.load_portfolio(user_id)
    )

    return {
        **get_portfolio_value(portfolio),
        "holdings": portfolio["holdings"],
        "transactions": get_transaction_history(portfolio),
        **price_status(),
    }


def owned_quantity(symbol, authorization):
    """How many shares of a symbol the caller's portfolio holds."""
    user_id = portfolio_owner(authorization)

    with demo_lock:
        portfolio = (
            demo_portfolio
            if user_id is None
            else supabase_api.load_portfolio(user_id)
        )
        return portfolio["holdings"].get(symbol, 0)


def execute_trade(user_id, trade_type, request):
    if user_id is None:
        trade = buy_stock if trade_type == "buy" else sell_stock
        return trade(demo_portfolio, request.symbol, request.quantity)

    stock = get_stock_price(request.symbol)

    if stock is None:
        raise ValueError("Stock not found")

    return supabase_api.apply_trade(
        user_id,
        trade_type,
        stock["symbol"],
        request.quantity,
        Decimal(str(stock["price"])),
        stock.get("data_mode", "manual_snapshot"),
    )


def trade_response(trade_type, request, authorization):
    user_id = portfolio_owner(authorization)

    with demo_lock:
        try:
            transaction = execute_trade(user_id, trade_type, request)
        except ValueError as exc:
            raise HTTPException(
                status_code=400,
                detail=str(exc)
            )

        return {
            "transaction": transaction,
            "portfolio": portfolio_response(user_id)
        }


@router.get("/stocks")
def list_stocks():
    return {
        "stocks": get_all_stocks(),
        **price_status(),
    }


@router.get("/portfolio")
def get_portfolio(authorization: str | None = Header(default=None)):
    user_id = portfolio_owner(authorization)

    with demo_lock:
        return portfolio_response(user_id)


@router.post("/portfolio/buy")
def buy(
    request: TradeRequest,
    authorization: str | None = Header(default=None),
):
    return trade_response("buy", request, authorization)


@router.post("/portfolio/sell")
def sell(
    request: TradeRequest,
    authorization: str | None = Header(default=None),
):
    return trade_response("sell", request, authorization)
