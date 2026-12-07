const { api } = require("./helpers");

/** Lait : 2 cartons de 24 en stock, 1 125 F/boîte, vendu 1 350 F la boîte. */
async function milkProduct(token, over = {}) {
  const res = await api()
    .post("/api/v1/products")
    .set("Authorization", `Bearer ${token}`)
    .send({
      name: "Lait Nido",
      natureCode: "POUDRE",
      presentationCode: "BOITE",
      baseUnit: { code: "BOITE", label: "Boîte" },
      packagings: [{ key: "carton", label: "Carton de 24", presentationCode: "CARTON", qtyInBase: 24, sellable: true }],
      purchase: { packagingKey: "carton", unitPrice: 24000, qty: 1, charges: [{ type: "TRANSPORT", amount: 3000 }] },
      prices: [{ packagingKey: "base", salePrice: 1350 }, { packagingKey: "carton", salePrice: 30000 }],
      initialStock: { packagingKey: "carton", qty: 2 },
      ...over,
    });
  return res.body.product;
}

module.exports = { milkProduct };
