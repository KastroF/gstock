/** Enveloppe un gestionnaire async : toute erreur part au middleware d'erreurs. */
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

/** Clé de comparaison d'un nom : sans accents, casse ni espaces superflus. */
const nameKey = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

module.exports = { wrap, nameKey, escapeRegex };
