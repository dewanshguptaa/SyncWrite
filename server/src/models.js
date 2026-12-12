import mongoose from "mongoose";

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true },
  password: { type: String, required: true }
}, { timestamps: true });

const versionSchema = new mongoose.Schema({
  content: String,
  savedAt: { type: Date, default: Date.now },
  savedBy: String
}, { _id: true });

const documentSchema = new mongoose.Schema({
  title: { type: String, default: "Untitled document" },
  content: { type: String, default: "# Welcome to SyncWrite\n\nStart writing together..." },
  owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  collaborators: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
  versions: [versionSchema]
}, { timestamps: true });

export const User = mongoose.model("User", userSchema);
export const Document = mongoose.model("Document", documentSchema);
