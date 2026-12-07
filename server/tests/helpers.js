process.env.NODE_ENV = "test";
const { MongoMemoryReplSet } = require("mongodb-memory-server");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const request = require("supertest");
const app = require("../src/app");
const User = require("../src/models/User.model");

let replSet;

/** Base MongoDB jetable en replica set : les transactions fonctionnent comme sur Atlas. */
async function startDb() {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
  await mongoose.connect(replSet.getUri());
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
}

async function stopDb() {
  await mongoose.disconnect();
  if (replSet) await replSet.stop();
}

async function clearDb() {
  await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
}

const api = () => request(app);

const validRegistration = (over = {}) => ({
  fullName: "Awa Diallo",
  phone: "077 12 34 56",
  password: "secret123",
  language: "fr",
  business: {
    name: "Supérette Bon Prix",
    businessType: "SUPERETTE",
    district: "Nzeng-Ayong",
    city: "Libreville",
    description: "Alimentation générale",
  },
  ...over,
});

async function createAdmin() {
  await User.create({
    fullName: "Admin",
    phone: "+241066000000",
    passwordHash: await bcrypt.hash("adminpass", 4),
    role: "SUPER_ADMIN",
    status: "ACTIVE",
  });
  const res = await api().post("/api/v1/auth/login").send({ phone: "066000000", password: "adminpass" });
  return res.body.accessToken;
}

module.exports = { startDb, stopDb, clearDb, api, validRegistration, createAdmin };

/** Commerçant inscrit ET validé : renvoie son jeton. */
async function activeMerchant(adminToken, over = {}) {
  const reg = (await api().post("/api/v1/auth/register").send(validRegistration(over))).body;
  await api().post(`/api/v1/admin/structures/${reg.structure.id}/approve`).set("Authorization", `Bearer ${adminToken}`);
  return reg.accessToken;
}

module.exports.activeMerchant = activeMerchant;
