import { test } from "node:test";
import assert from "node:assert/strict";
import { readImport } from "../web/features/settings/import";
test("inert Chrome import keeps paths and rejects unsafe or duplicate URLs", () => {
	const p = readImport(
		'<DL><DT><H3>ไทย</H3><DL><DT><A HREF="https://a.com">A</A><DT><A HREF="javascript:alert(1)">x</A><script>throw Error()</script><img src="https://tracking.com"><DT><A HREF="https://a.com">B</A></DL></DL>',
	);
	assert.deepEqual(p.items[0].path, ["ไทย"]);
	assert.equal(p.invalid, 1);
	assert.equal(p.duplicates, 1);
});
test("Chrome import keeps links whose percent encoding is not UTF-8", () => {
	const p = readImport(
		'<DL><DT><A HREF="https://a.com/50%-off">A</A><DT><A HREF="https://a.com/%A1%D2">B</A></DL>',
	);
	assert.equal(p.invalid, 0);
	assert.deepEqual(
		p.items.map((i) => i.original_url),
		["https://a.com/50%-off", "https://a.com/%A1%D2"],
	);
});
