/**
 * Business-document fields edited with RichTextEditor and rendered as the
 * Markdown subset in src/lib/markdown/parse.ts. Internal project paths; `[]`
 * stands for any list item. Keep in sync with the edit pages — the MCP layer
 * uses this to tell agents which fields render formatting.
 */
export const RICH_TEXT_FIELDS: ReadonlySet<string> = new Set([
  "onePager.problem",
  "onePager.customer",
  "onePager.solution",
  "onePager.differentiation",
  "icp.customerProfile",
  "icp.buyerDecisionMaker",
  "icp.painPoints",
  "icp.currentAlternatives",
  "icp.buyingTriggers",
  "valueProp.whatYouSell",
  "valueProp.customerOutcome",
  "valueProp.scope",
  "valueProp.whyBuyNow",
  "validationPlan.successFailureCriteria",
  "mvpScope.mustHaveFunctionality",
  "mvpScope.explicitlyExcluded",
  "mvpScope.userFlow",
  "gtmPlan.acquisitionChannels",
  "gtmPlan.salesProcess",
  "gtmPlan.messaging",
  "salesDocs.proposalTemplate",
  "salesDocs.faq[].answer",
  "contractTerms.scope",
  "contractTerms.payment",
  "contractTerms.ip",
  "contractTerms.liability",
  "contractTerms.cancellation",
  "contractTerms.supportTerms",
  "pilotReport.whoContacted",
  "pilotReport.salesResults",
]);

/** True when an internal path (item selectors like `[faq_1]` allowed) is a rich-text field. */
export function isRichTextField(internalPath: string): boolean {
  return RICH_TEXT_FIELDS.has(internalPath.replace(/\[[^\]]*\]/g, "[]"));
}

/** One-line description of the supported Markdown subset, shared by the MCP instructions and docs. */
export const RICH_TEXT_FORMAT_HINT =
  "Markdown subset: # / ## / ### headings, - bullet and 1. numbered lists (one level), **bold**, *italic*, ~~strikethrough~~, `code`, > quotes, --- rules and [links](https://…). No tables, images, nested lists or HTML. Plain text is still valid.";
