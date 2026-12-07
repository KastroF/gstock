const { it } = require("node:test");
const assert = require("node:assert/strict");
const { normalizePhone } = require("@gstock/shared");

it("normalise les écritures d'un même numéro gabonais", () => {
  for (const v of ["077123456", "+241 077 12 34 56", "00241077123456", "77 12 34 56", "241077123456"]) {
    assert.equal(normalizePhone(v), "+241077123456", v);
  }
  assert.equal(normalizePhone("+237677123456"), "+237677123456");
  assert.equal(normalizePhone("123"), null);
  assert.equal(normalizePhone(""), null);
});
