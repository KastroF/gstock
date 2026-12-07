const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { computeCost, suggestPrice, describePrice, weightedAverageCost, applyRounding } = require("@gstock/shared");

describe("Moteur de prix", () => {
  it("exemple du cahier des charges : carton 24 000 F + 3 000 F de frais → 1 125 F la boîte", () => {
    const c = computeCost({ unitPrice: 24000, qty: 1, qtyInBase: 24, charges: [2000, 1000] });
    assert.equal(c.total, 27000);
    assert.equal(c.unitCostBase, 1125);
  });

  it("frais répartis une seule fois sur plusieurs cartons", () => {
    const c = computeCost({ unitPrice: 24000, qty: 3, qtyInBase: 24, charges: [3000] });
    assert.equal(c.unitCostBase, 1041.6667); // (72 000 + 3 000) / 72
  });

  it("marge sur le coût, taux de marque, bénéfice fixe", () => {
    assert.equal(suggestPrice({ unitCostBase: 1125, method: "MARKUP_ON_COST", value: 20 }).price, 1350);
    const m = suggestPrice({ unitCostBase: 1125, method: "MARGIN_ON_PRICE", value: 20 });
    assert.equal(m.price, 1406); // 1 125 / 0,8 = 1 406,25
    assert.equal(suggestPrice({ unitCostBase: 1125, method: "FIXED_PROFIT", value: 200 }).price, 1325);
  });

  it("le prix d'un carton = 24 boîtes, pas une boîte", () => {
    assert.equal(suggestPrice({ unitCostBase: 1125, qtyInBase: 24, method: "MARKUP_ON_COST", value: 20 }).price, 32400);
    assert.equal(suggestPrice({ unitCostBase: 1125, qtyInBase: 24, method: "FIXED_PROFIT", value: 200 }).price, 31800);
  });

  it("arrondi au palier supérieur, jamais en dessous", () => {
    assert.equal(applyRounding(1406.25, 25), 1425);
    assert.equal(applyRounding(1350, 25), 1350);
    assert.equal(applyRounding(1350.00000001, 25), 1350);
  });

  it("taux de marque ≥ 100 % refusé", () => {
    assert.throws(() => suggestPrice({ unitCostBase: 100, method: "MARGIN_ON_PRICE", value: 100 }), /INVALID_MARGIN/);
  });

  it("décrit un prix choisi : marge, taux, vente à perte", () => {
    const d = describePrice(1125, 1350);
    assert.equal(d.margin, 225);
    assert.equal(d.markupRate, 20);
    assert.equal(d.marginRate, 16.6667);
    assert.equal(describePrice(1125, 1000).belowCost, true);
  });

  it("coût moyen pondéré", () => {
    assert.equal(weightedAverageCost({ stockQty: 10, stockCost: 1000, inQty: 10, inCost: 1200 }), 1100);
    assert.equal(weightedAverageCost({ stockQty: 0, stockCost: 1000, inQty: 5, inCost: 1200 }), 1200);
  });
});

const { allocate, computeSupply } = require("@gstock/shared");

describe("Répartition des frais", () => {
  it("la somme répartie vaut exactement le total (plus fort reste)", () => {
    assert.deepEqual(allocate(1000, [1, 1, 1]), [334, 333, 333]);
    assert.deepEqual(allocate(1, [5, 5]), [1, 0]);
    for (const total of [0, 1, 7, 999, 3001, 123457]) {
      const a = allocate(total, [48000, 12000, 777, 3]);
      assert.equal(a.reduce((x, y) => x + y, 0), total);
    }
  });

  it("par valeur ou par quantité ; marchandises gratuites → parts égales", () => {
    const lines = [
      { qty: 2, qtyInBase: 24, unitPrice: 24000 },
      { qty: 1, qtyInBase: 12, unitPrice: 6000 },
    ];
    assert.deepEqual(computeSupply(lines, [3000], "BY_VALUE").lines.map((l) => l.allocatedCharges), [2667, 333]);
    assert.deepEqual(computeSupply(lines, [3000], "BY_QUANTITY").lines.map((l) => l.allocatedCharges), [2400, 600]);
    assert.deepEqual(allocate(100, [0, 0]), [50, 50]);
  });

  it("répartition manuelle : doit égaler le total des frais", () => {
    const lines = [{ qty: 1, qtyInBase: 24, unitPrice: 24000, manualCharges: 1000 }];
    assert.throws(() => computeSupply(lines, [3000], "MANUAL"), /ALLOCATION_MISMATCH/);
    assert.equal(computeSupply([{ ...lines[0], manualCharges: 3000 }], [3000], "MANUAL").lines[0].unitCostBase, 1125);
  });
});
