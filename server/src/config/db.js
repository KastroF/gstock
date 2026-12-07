const mongoose = require("mongoose");

mongoose.set("strictQuery", true);

async function connectDb(uri) {
  await mongoose.connect(uri, { autoIndex: true });
  return mongoose.connection;
}

module.exports = { connectDb };
