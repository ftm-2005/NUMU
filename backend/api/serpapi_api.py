
import serpapi
from config import SERPAPI_KEY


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


def search_multiple_topics(queries: list[str]):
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
