const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");

// Starts a small MongoDB that lives inside this project (no installation, no account needed).
// Used when MONGO_URI is empty, so the panel runs out of the box. The first start downloads the database program once (about 1-3 minutes).
async function startEmbedded({ persistent }) {
  let MongoMemoryServer;
  try {
    ({ MongoMemoryServer } = require("mongodb-memory-server"));
  } catch {
    throw new Error(
      "MONGO_URI is empty and the built-in database is not installed.\n" +
      "  Fix 1: run `npm install` again in this folder (it installs the built-in database).\n" +
      "  Fix 2: put a MongoDB connection string in server/.env as MONGO_URI=... (MongoDB Atlas free cluster or a local MongoDB)."
    );
  }
  const instance = {};
  if (persistent) {
    const dbPath = path.join(process.cwd(), ".data", "mongo");
    fs.mkdirSync(dbPath, { recursive: true });
    instance.dbPath = dbPath;                       // data survives restarts
    instance.storageEngine = "wiredTiger";
    if (process.env.EMBEDDED_DB_PORT) instance.port = Number(process.env.EMBEDDED_DB_PORT);
  }
  const mongod = await MongoMemoryServer.create({ instance });
  const stop = async () => { try { await mongod.stop({ doCleanup: !persistent }); } catch { /* already stopped */ } };
  process.once("SIGINT", async () => { await stop(); process.exit(0); });
  process.once("SIGTERM", async () => { await stop(); process.exit(0); });
  return { uri: mongod.getUri(persistent ? "nagpurdial" : "nagpurdial_test"), stop };
}

// Returns { embedded: true|false }.
module.exports = async function connectDB(uri = process.env.MONGO_URI) {
  mongoose.set("strictQuery", true);
  let embedded = false;
  if (!uri) {
    if (process.env.NODE_ENV === "production") throw new Error("MONGO_URI is missing. Add it to server/.env.");
    console.log("MONGO_URI is empty: starting the built-in database (data is saved in server/.data). First start may take a few minutes...");
    uri = (await startEmbedded({ persistent: true })).uri;
    embedded = true;
  }
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  } catch (err) {
    throw new Error(`${err.message}\n  Check MONGO_URI in server/.env. For MongoDB Atlas: allow your IP address under Network Access and URL-encode special characters in the password.`);
  }
  return { embedded };
};

// For automatic tests: a throw-away in-memory database, used when TEST_MONGO_URI is not set.
module.exports.temporary = () => startEmbedded({ persistent: false });
