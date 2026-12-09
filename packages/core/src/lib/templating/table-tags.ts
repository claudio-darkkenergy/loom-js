// Table tag classes shared by the table-scope scan and `el()`'s prebuilt
// templates.

// Any tag that puts the parser into a table insertion mode somewhere.
export const TABLE_TAG =
    /^(?:caption|col|colgroup|table|tbody|td|tfoot|th|thead|tr)$/;
// Elements whose content model rejects character tokens — a slot token
// directly inside one needs a comment marker. `td`/`th`/`caption` allow text,
// so they are deliberately absent.
export const TABLE_CONTENT_SCOPE = /^(?:colgroup|table|tbody|tfoot|thead|tr)$/;
