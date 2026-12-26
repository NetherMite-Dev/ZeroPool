import { callOpenAiCompatible, type AdapterCallContext } from "./openaiCompatible.js";
import { callPollinationsImageClassic } from "./pollinationsImage.js";
import { callAiHordeImage, callAiHordeText } from "./aiHorde.js";
import {
  callArxivSearch,
  callDuckDuckGoSearch,
  callGithubSearch,
  callHnAlgoliaSearch,
  callOpenAlexSearch,
  callSearxngSearch,
  callWikipediaSearch,
} from "./searchAdapters.js";
import { callDirectHtmlReader, callJinaReader } from "./readerAdapters.js";
import { jsonError } from "./multimodalHelpers.js";

export async function dispatchAdapter(ctx: AdapterCallContext): Promise<Response> {
  switch (ctx.provider.adapter) {
    case "openai-compatible":
      return callOpenAiCompatible(ctx);
    case "pollinations-image-classic":
      return callPollinationsImageClassic(ctx);
    case "ai-horde-image":
      return callAiHordeImage(ctx);
    case "ai-horde-text":
      return callAiHordeText(ctx);
    case "duckduckgo-search":
      return callDuckDuckGoSearch(ctx);
    case "wikipedia-search":
      return callWikipediaSearch(ctx);
    case "searxng-search":
      return callSearxngSearch(ctx);
    case "hn-algolia-search":
      return callHnAlgoliaSearch(ctx);
    case "arxiv-search":
      return callArxivSearch(ctx);
    case "openalex-search":
      return callOpenAlexSearch(ctx);
    case "github-search":
      return callGithubSearch(ctx);
    case "jina-reader":
      return callJinaReader(ctx);
    case "direct-html-reader":
      return callDirectHtmlReader(ctx);
    default:
      return jsonError(`Unsupported adapter: ${String(ctx.provider.adapter)}`, 501, "unsupported_adapter");
  }
}
