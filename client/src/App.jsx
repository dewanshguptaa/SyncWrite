import { useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { io } from "socket.io-client";
import { marked } from "marked";
import DOMPurify from "dompurify";
import { Plus, FileText, LogOut, Users, History, Eye, Code2, Save, Share2, ChevronLeft, Loader2 } from "lucide-react";

const API = import.meta.env.VITE_API_URL || "http://localhost:5000";
const client = axios.create({ baseURL: API });
const token = () => localStorage.getItem("syncwrite-token");
client.interceptors.request.use(config => { if (token()) config.headers.Authorization = "Bearer " + token(); return config; });
marked.setOptions({ breaks: true, gfm: true });

export default function App() {
  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem("syncwrite-user") || "null"));
  const [authMode, setAuthMode] = useState("login");
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [docs, setDocs] = useState([]);
  const [active, setActive] = useState(null);
  const [content, setContent] = useState("");
  const [title, setTitle] = useState("");
  const [view, setView] = useState("split");
  const [versions, setVersions] = useState([]);
  const [showVersions, setShowVersions] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const socketRef = useRef(null);
  const timer = useRef(null);
  const remoteUpdate = useRef(false);
  const preview = useMemo(() => DOMPurify.sanitize(marked.parse(content || "")), [content]);

  const message = text => { setNotice(text); setTimeout(() => setNotice(""), 2800); };
  const logout = () => { localStorage.removeItem("syncwrite-token"); localStorage.removeItem("syncwrite-user"); socketRef.current?.disconnect(); setUser(null); setActive(null); setDocs([]); };

  async function authenticate(e) {
    e.preventDefault();
    try {
      const endpoint = authMode === "login" ? "/api/auth/login" : "/api/auth/register";
      const { data } = await client.post(endpoint, form);
      localStorage.setItem("syncwrite-token", data.token);
      localStorage.setItem("syncwrite-user", JSON.stringify(data.user));
      setUser(data.user);
    } catch (err) { message(err.response?.data?.message || "Unable to sign in"); }
  }

  async function loadDocs() {
    try { const { data } = await client.get("/api/documents"); setDocs(data); }
    catch { message("Could not load documents"); }
  }
  useEffect(() => { if (user) loadDocs(); }, [user]);

  async function createDoc() {
    try { const { data } = await client.post("/api/documents", { title: "Untitled document" }); await loadDocs(); openDoc(data._id); }
    catch { message("Could not create document"); }
  }
  async function openDoc(id) {
    try {
      const { data } = await client.get("/api/documents/" + id);
      setActive(data._id); setTitle(data.title); setContent(data.content);
      if (socketRef.current) socketRef.current.disconnect();
      const socket = io(API, { auth: { token: token() } });
      socketRef.current = socket;
      socket.emit("document:join", data._id);
      socket.on("document:updated", update => { remoteUpdate.current = true; setContent(update.content); message(update.by + " made an update"); });
    } catch { message("Could not open document"); }
  }
  async function saveDoc() {
    if (!active) return;
    setSaving(true);
    try { await client.put("/api/documents/" + active, { title, content }); await loadDocs(); }
    catch { message("Save failed"); }
    finally { setSaving(false); }
  }
  useEffect(() => {
    if (!active) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try { await client.put("/api/documents/" + active, { title, content }); await loadDocs(); }
      catch { /* keep editing; next change retries */ }
    }, 900);
    return () => clearTimeout(timer.current);
  }, [content, title, active]);

  function changeContent(value) {
    setContent(value);
    if (remoteUpdate.current) { remoteUpdate.current = false; return; }
    socketRef.current?.emit("document:change", { id: active, content: value });
  }
  async function getVersions() {
    try { const { data } = await client.get("/api/documents/" + active + "/versions"); setVersions(data); setShowVersions(true); }
    catch { message("Could not load version history"); }
  }
  async function restoreVersion(id) {
    try { const { data } = await client.post("/api/documents/" + active + "/restore/" + id); setContent(data.content); setShowVersions(false); message("Version restored"); }
    catch { message("Could not restore version"); }
  }
  async function invite() {
    try { const { data } = await client.post("/api/documents/" + active + "/invite", { email: inviteEmail }); message(data.message); setInviteEmail(""); }
    catch (err) { message(err.response?.data?.message || "Invite failed"); }
  }

  if (!user) return <main className="auth-shell"><div className="auth-card"><div className="brand-mark">S</div><p className="eyebrow">YOUR SHARED WORKSPACE</p><h1>Ideas, in sync.</h1><p className="muted">A calm space to write, think and collaborate in real time.</p><form onSubmit={authenticate}>
    {authMode === "register" && <input placeholder="Your name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required />}
    <input type="email" placeholder="Email address" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} required />
    <input type="password" placeholder="Password (8+ characters)" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} minLength="8" required />
    <button className="primary full" type="submit">{authMode === "login" ? "Sign in" : "Create account"}</button></form>
    <p className="switch-auth">{authMode === "login" ? "New to SyncWrite?" : "Already have an account?"} <button onClick={() => setAuthMode(authMode === "login" ? "register" : "login")}>{authMode === "login" ? "Create an account" : "Sign in"}</button></p>
    {notice && <div className="toast">{notice}</div>}</div></main>;

  return <div className="app-shell"><aside className="sidebar"><div className="brand"><span className="brand-mark small">S</span><span>syncwrite</span></div><div className="workspace-label">WORKSPACE <button onClick={createDoc} title="New document"><Plus size={17}/></button></div><button className="new-doc" onClick={createDoc}><Plus size={16}/> New document</button><div className="doc-list">{docs.map(doc => <button key={doc._id} className={"doc-item " + (active === doc._id ? "selected" : "")} onClick={() => openDoc(doc._id)}><FileText size={16}/><span>{doc.title}</span></button>)}</div><div className="profile"><div className="avatar">{user.name?.[0]?.toUpperCase()}</div><div className="profile-info"><strong>{user.name}</strong><span>{user.email}</span></div><button className="icon-button" onClick={logout} title="Sign out"><LogOut size={17}/></button></div></aside>
  <main className="main-area">{active ? <><header className="topbar"><div className="crumb"><button className="icon-button" onClick={() => { setActive(null); socketRef.current?.disconnect(); }}><ChevronLeft size={18}/></button><span>Documents</span><span className="slash">/</span><input className="title-input" value={title} onChange={e => setTitle(e.target.value)} /></div><div className="top-actions"><span className="live-dot">Live</span><button className="outline" onClick={() => { const email = window.prompt("Invite a registered user by email"); if (email) { setInviteEmail(email); client.post("/api/documents/" + active + "/invite", { email }).then(({data}) => message(data.message)).catch(err => message(err.response?.data?.message || "Invite failed")); } }}><Share2 size={15}/> Share</button><button className="outline" onClick={getVersions}><History size={15}/> History</button><button className="primary" onClick={saveDoc}><Save size={15}/> {saving ? "Saving" : "Save"}</button></div></header>
  <div className="editor-toolbar"><div><span className="doc-label">MARKDOWN DOCUMENT</span></div><div className="toolbar-right"><div className="view-toggle"><button className={view === "edit" ? "active" : ""} onClick={() => setView("edit")}><Code2 size={15}/> Editor</button><button className={view === "split" ? "active" : ""} onClick={() => setView("split")}>Split</button><button className={view === "preview" ? "active" : ""} onClick={() => setView("preview")}><Eye size={15}/> Preview</button></div></div></div>
  <section className={"workspace " + view}><div className="pane editor-pane"><div className="pane-head">EDITOR <span>Markdown supported</span></div><textarea spellCheck="false" value={content} onChange={e => changeContent(e.target.value)} placeholder="Start writing in Markdown..." /></div><div className="pane preview-pane"><div className="pane-head">LIVE PREVIEW <span><span className="live-dot"/> Updating</span></div><article className="markdown-body" dangerouslySetInnerHTML={{ __html: preview }} /></div></section>
  <footer className="statusbar"><span><span className="live-dot"/> Connected to workspace</span><span>{content.length} characters · Markdown</span></footer>
  {showVersions && <div className="modal-backdrop" onClick={() => setShowVersions(false)}><div className="modal" onClick={e => e.stopPropagation()}><div className="modal-title"><div><h2>Version history</h2><p className="muted">Restore an earlier saved version.</p></div><button className="icon-button" onClick={() => setShowVersions(false)}>×</button></div>{versions.length ? versions.map(v => <div className="version-row" key={v._id}><div><strong>{new Date(v.savedAt).toLocaleString()}</strong><small>Saved by {v.savedBy || "Collaborator"}</small></div><button className="outline" onClick={() => restoreVersion(v._id)}>Restore</button></div>) : <p className="muted empty">No previous versions yet.</p>}</div></div>}
  </> : <div className="welcome"><div className="welcome-icon"><FileText size={25}/></div><p className="eyebrow">YOUR WRITING SPACE</p><h1>Make room for good ideas.</h1><p className="muted">Create a document and invite others to write with you.</p><button className="primary" onClick={createDoc}><Plus size={16}/> Create a document</button></div>}</main>{notice && <div className="toast">{notice}</div>}</div>;
}
