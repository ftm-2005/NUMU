
import json
import re

import serpapi
from config import OPENAI_API_KEY, OPENAI_MODEL, SERPAPI_KEY


class NewsSearchError(RuntimeError):
    """The news search could not run at all. The message is safe to show to users."""


def search_news(query: str, limit: int = 5):
    if not SERPAPI_KEY:
        raise NewsSearchError("News search isn't set up on the server yet (SERPAPI_KEY is missing).")

    client = serpapi.Client(api_key=SERPAPI_KEY)

    results = client.search({
        "engine": "google_news",
        "q": query,
        "hl": "en"
    })

    print(f"\n[SEARCH] {query}")

    print(
        "[SERPAPI STATUS]",
        results.get("search_metadata", {}).get("status")
    )

    print(
        "[SERPAPI ERROR]",
        results.get("error")
    )

    print(
        "[NEWS RESULTS]",
        len(results.get("news_results", []))
    )

    articles = []

    for item in results.get("news_results", []):
        if len(articles) >= limit:
            break

        if not isinstance(item, dict):
            continue

        title = item.get("title")
        url = item.get("link") or item.get("url")
        published_at = (
            item.get("published_at")
            or item.get("date")
        )

        source = item.get("source")
        if isinstance(source, dict):
            source = source.get("name")

        # Skip articles without usable titles or links.
        if not isinstance(title, str) or not title.strip():
            continue

        if not isinstance(url, str) or not url.startswith("https://"):
            continue

        articles.append({
            "title": title,
            "source": source,
            "publisher": source,
            "url": url,
            "published_at": published_at,
            "snippet": item.get("snippet") or "",
            "query": query
        })

    return articles


def _openai_news_search(queries, limit=10):
    """News search without SerpAPI: OpenAI's built-in web search finds recent articles.
    Links it makes up are dropped later, when prepare_sources downloads each page."""
    from openai import OpenAI

    client = OpenAI(api_key=OPENAI_API_KEY)
    listed = "\n".join(f"- {q}" for q in queries[:5])
    prompt = (
        "Search the web for recent news articles (ideally from the last 30 days) for these topics:\n"
        f"{listed}\n\n"
        f"Return up to {limit} real articles you actually found, as JSON only, no other text:\n"
        '{"articles": [{"title": "...", "url": "https://...", "publisher": "...", '
        '"published_at": "YYYY-MM-DD", "snippet": "one sentence", "query": "the topic it answers"}]}\n'
        "Use the article's own https link, not a search page. Skip anything you can't date."
    )
    response = None
    last_error = None
    for tool in ("web_search", "web_search_preview"):
        try:
            response = client.responses.create(
                model=OPENAI_MODEL, tools=[{"type": tool}], input=prompt, store=False
            )
            break
        except Exception as exc:          # older models only know web_search_preview
            last_error = exc
    if response is None:
        raise NewsSearchError("News search isn't responding right now. Try again in a minute.") from last_error

    text = response.output_text or ""
    match = re.search(r"\{.*\}", text, re.S)
    try:
        items = json.loads(match.group(0)).get("articles", []) if match else []
    except ValueError:
        items = []

    articles = []
    for item in items:
        if not isinstance(item, dict):
            continue
        url = str(item.get("url") or "").split("?utm_")[0]
        title = str(item.get("title") or "").strip()
        if not title or not url.startswith("https://"):
            continue
        articles.append({
            "title": title,
            "source": item.get("publisher"),
            "publisher": item.get("publisher"),
            "url": url,
            "published_at": item.get("published_at"),
            "snippet": item.get("snippet") or "",
            "query": item.get("query") or "",
        })
    print(f"[OPENAI SEARCH] {len(articles)} articles")
    return articles[:limit]


def search_multiple_topics(queries: list[str]):
    if not SERPAPI_KEY:
        if OPENAI_API_KEY and OPENAI_MODEL:
            return _openai_news_search(queries)
        raise NewsSearchError("News search isn't set up on the server yet (SERPAPI_KEY is missing).")

    all_articles = []
    seen_links = set()

    failures = []

    for query in queries[:5]:
        try:
            articles = search_news(query)
        except NewsSearchError:
            raise
        except Exception as exc:          # one failed search shouldn't sink the report
            print(f"[SEARCH FAILED] {query}: {exc}")
            failures.append(exc)
            continue

        for article in articles:
            url = article.get("url")

            if not url or url in seen_links:
                continue

            seen_links.add(url)
            all_articles.append(article)

    if not all_articles and failures and len(failures) == len(queries[:5]):
        text = str(failures[-1]).lower()
        if any(w in text for w in ("401", "unauthorized", "invalid api key")):
            raise NewsSearchError("News search was refused: the SERPAPI_KEY on the server is not valid.")
        if any(w in text for w in ("429", "run out", "limit", "quota")):
            raise NewsSearchError("News search has used up its monthly searches. Try again later.")
        raise NewsSearchError("News search isn't responding right now. Try again in a minute.")

    return all_articles
