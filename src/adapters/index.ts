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
import { callLibreTranslate, callMyMemoryTranslate } from "./translateAdapters.js";
import {
  callCrossrefSearch,
  callDblpSearch,
  callDoajSearch,
  callEuropePmcSearch,
  callGenericTool,
  callGutendexSearch,
  callOpenLibrarySearch,
  callPubmedSearch,
  callStackExchangeSearch,
} from "./toolAdapters.js";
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
    case "mymemory-translate":
      return callMyMemoryTranslate(ctx);
    case "libretranslate":
      return callLibreTranslate(ctx);
    case "crossref-search":
      return callCrossrefSearch(ctx);
    case "pubmed-search":
      return callPubmedSearch(ctx);
    case "europepmc-search":
      return callEuropePmcSearch(ctx);
    case "dblp-search":
      return callDblpSearch(ctx);
    case "doaj-search":
      return callDoajSearch(ctx);
    case "openlibrary-search":
      return callOpenLibrarySearch(ctx);
    case "gutendex-search":
      return callGutendexSearch(ctx);
    case "stackexchange-search":
      return callStackExchangeSearch(ctx);
    case "generic-tool":
      return callGenericTool(ctx);
    default:
      return jsonError(`Unsupported adapter: ${String(ctx.provider.adapter)}`, 501, "unsupported_adapter");
  }
}
