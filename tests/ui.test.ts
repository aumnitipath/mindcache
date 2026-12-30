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
