import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.env") });
import express from "express";
import http from "http";
import cors from "cors";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { Server } from "socket.io";
import { User, Document } from "./models.js";

if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is required. Add it to the root .env file.");
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) throw new Error("JWT_SECRET must be set to a random value of at least 32 characters.");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: process.env.CLIENT_URL || "http://localhost:5173", methods: ["GET", "POST", "PUT", "DELETE"] } });
app.use(cors({ origin: process.env.CLIENT_URL || "http://localhost:5173" }));
app.use(express.json({ limit: "1mb" }));

const auth = async (req, res, next) => {
  try {
    const token = (req.headers.authorization || "").replace("Bearer ", "");
    const data = jwt.verify(token, process.env.JWT_SECRET);
    req.user = await User.findById(data.id).select("-password");
    if (!req.user) return res.status(401).json({ message: "Account not found" });
    next();
  } catch { res.status(401).json({ message: "Please sign in again" }); }
};

app.get("/api/health", (_, res) => res.json({ status: "ok", app: "SyncWrite" }));

app.post("/api/auth/register", async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    if (!name || name.length > 80 || !/^\S+@\S+\.\S+$/.test(email) || password.length < 8) {
      return res.status(400).json({ message: "Enter a valid name and email, and a password of at least 8 characters" });
    }
    if (await User.findOne({ email })) return res.status(409).json({ message: "Email is already registered" });
    const user = await User.create({ name, email, password: await bcrypt.hash(password, 12) });
    const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: "7d" });
    res.status(201).json({ token, user: { id: user._id, name: user.name, email: user.email } });
  } catch (e) { res.status(500).json({ message: "Could not create account" }); }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const user = await User.findOne({ email });
    if (!user || !(await bcrypt.compare(String(req.body.password || ""), user.password))) {
      return res.status(401).json({ message: "Invalid email or password" });
    }
    const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: "7d" });
    res.json({ token, user: { id: user._id, name: user.name, email: user.email } });
  } catch {
    res.status(500).json({ message: "Could not sign in right now" });
  }
});

app.get("/api/documents", auth, async (req, res) => {
  const docs = await Document.find({ $or: [{ owner: req.user._id }, { collaborators: req.user._id }] }).sort({ updatedAt: -1 }).select("title updatedAt owner");
  res.json(docs);
});

app.post("/api/documents", auth, async (req, res) => {
  const doc = await Document.create({ title: req.body.title || "Untitled document", owner: req.user._id });
  res.status(201).json(doc);
});

app.get("/api/documents/:id", auth, async (req, res) => {
  const doc = await Document.findOne({ _id: req.params.id, $or: [{ owner: req.user._id }, { collaborators: req.user._id }] });
  if (!doc) return res.status(404).json({ message: "Document not found" });
  res.json(doc);
});

app.put("/api/documents/:id", auth, async (req, res) => {
  const doc = await Document.findOne({ _id: req.params.id, $or: [{ owner: req.user._id }, { collaborators: req.user._id }] });
  if (!doc) return res.status(404).json({ message: "Document not found" });
  if (typeof req.body.title === "string") doc.title = req.body.title.trim().slice(0, 120) || "Untitled document";
  if (typeof req.body.content === "string") {
    if (doc.content !== req.body.content) {
      doc.versions.push({ content: doc.content, savedBy: req.user.name });
      if (doc.versions.length > 50) doc.versions.splice(0, doc.versions.length - 50);
    }
    doc.content = req.body.content;
  }
  await doc.save();
  res.json(doc);
});

app.get("/api/documents/:id/versions", auth, async (req, res) => {
  const doc = await Document.findOne({ _id: req.params.id, $or: [{ owner: req.user._id }, { collaborators: req.user._id }] }).select("versions");
  if (!doc) return res.status(404).json({ message: "Document not found" });
  res.json(doc.versions.slice(-30).reverse());
});

app.post("/api/documents/:id/restore/:versionId", auth, async (req, res) => {
  const doc = await Document.findOne({ _id: req.params.id, $or: [{ owner: req.user._id }, { collaborators: req.user._id }] });
  if (!doc) return res.status(404).json({ message: "Document not found" });
  const version = doc.versions.id(req.params.versionId);
  if (!version) return res.status(404).json({ message: "Version not found" });
  doc.versions.push({ content: doc.content, savedBy: req.user.name });
  if (doc.versions.length > 50) doc.versions.splice(0, doc.versions.length - 50);
  doc.content = version.content;
  await doc.save();
  io.to(String(doc._id)).emit("document:updated", { content: doc.content, by: "A collaborator" });
  res.json(doc);
});

// Serve the built React app from the same service in production.
const clientDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../client/dist");
app.use(express.static(clientDist));
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/")) return res.status(404).json({ message: "API route not found" });
  res.sendFile(path.join(clientDist, "index.html"), err => { if (err) next(); });
});

app.post("/api/documents/:id/invite", auth, async (req, res) => {
  const doc = await Document.findOne({ _id: req.params.id, owner: req.user._id });
  const invited = await User.findOne({ email: (req.body.email || "").toLowerCase() });
  if (!doc) return res.status(404).json({ message: "Only the owner can invite collaborators" });
  if (!invited) return res.status(404).json({ message: "No account found for that email" });
  if (String(invited._id) !== String(req.user._id) && !doc.collaborators.includes(invited._id)) doc.collaborators.push(invited._id);
  await doc.save();
  res.json({ message: "Collaborator added" });
});

io.use(async (socket, next) => {
  try {
    const data = jwt.verify(socket.handshake.auth.token, process.env.JWT_SECRET);
    socket.user = await User.findById(data.id);
    if (!socket.user) return next(new Error("Unauthorized"));
    next();
  } catch { next(new Error("Unauthorized")); }
});

io.on("connection", socket => {
  socket.on("document:join", async id => {
    const doc = await Document.findOne({ _id: id, $or: [{ owner: socket.user._id }, { collaborators: socket.user._id }] });
    if (doc) socket.join(String(doc._id));
  });
  socket.on("document:change", async ({ id, content }) => {
    if (typeof content !== "string" || content.length > 500000) return;
    const doc = await Document.findOne({ _id: id, $or: [{ owner: socket.user._id }, { collaborators: socket.user._id }] });
    if (!doc) return;
    socket.to(String(id)).emit("document:updated", { content, by: socket.user.name });
  });
});

const port = process.env.PORT || 5000;
mongoose.connect(process.env.MONGODB_URI)
  .then(() => server.listen(port, () => console.log("SyncWrite API running on " + port)))
  .catch(err => { console.error("MongoDB connection failed:", err.message); process.exit(1); });
