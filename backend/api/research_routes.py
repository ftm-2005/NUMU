
from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field

from api.qse_api import get_stock_price
from agents.research_agent import research_company
from api.serpapi_api import NewsSearchError
from api.openai_api import ai_error_message

router = APIRouter(
    prefix="/api/research",
    tags=["Company Research"]
)


class ResearchRequest(BaseModel):
    symbol: str = Field(min_length=1, max_length=12)


@router.post("/company")
def research_stock(request: ResearchRequest, authorization: str | None = Header(default=None)):
    symbol = request.symbol.strip().upper()

    stock = get_stock_price(symbol)

    if stock is None:
        raise HTTPException(
            status_code=404,
            detail="Company not found on the QSE."
        )

    try:
        # Use the registered company name, not arbitrary
        # user-supplied text.
        report = research_company(
            company=stock["company"],
            sector=stock.get("sector") or "Unknown",
            description=stock.get("description") or (
                f"{stock['company']} is a company listed "
                "on the Qatar Stock Exchange."
            )
        )

        # Keep it on the pinned agent so it is still there next visit.
        from api.agent_routes import save_research
        save_research(authorization, symbol, report)

        return {
            "symbol": symbol,
            "company": stock["company"],
            "report": report
        }

    except NewsSearchError as e:
        print("[RESEARCH] news search failed:", e)
        raise HTTPException(status_code=503, detail=str(e)) from e

    except Exception as e:
        import traceback

        print("\n===== RESEARCH ERROR =====")
        traceback.print_exc()
        print("==========================\n")

        raise HTTPException(
            status_code=502,
            detail=ai_error_message(e, "Company research is temporarily unavailable")
        ) from e
