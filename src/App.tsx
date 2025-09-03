import React, { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { motion } from "framer-motion";
import { ForceGraph2D } from "react-force-graph";

// === Types ===
type PrefillPayload = { name?: string; address?: string; purpose?: string };

type CaseRecord = {
  id: number;
  name: string;
  type: "Person" | "Business" | "Property";
  status: string;
  address?: string;
  emails?: string[];
  phones?: string[];
  websites?: string[];
};

// === Utils ===
const mapsSearchURL = (address: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
const mapsEmbedURL = (address: string) =>
  `https://www.google.com/maps?q=${encodeURIComponent(address)}&output=embed`;

// --- naive chat command parser ---
function parseCommand(input: string): PrefillPayload {
  const text = input.trim();
  const out: PrefillPayload = {};
  const purposeMap: Record<string, string> = {
    tenant: "Tenant Screening",
    employment: "Employment Screening (consent required)",
    due: "Due Diligence",
    litigation: "Litigation Support",
    dating: "Personal / Dating Check",
  };
  const lower = text.toLowerCase();
  for (const k of Object.keys(purposeMap)) {
    if (lower.includes(k)) {
      out.purpose = purposeMap[k];
      break;
    }
  }
  const atIdx = lower.indexOf(" at ");
  if (atIdx !== -1) {
    const addr = text.slice(atIdx + 4).trim();
    if (addr.length > 4) out.address = addr;
    const before = text.slice(0, atIdx).trim();
    const nameMatch = before.match(/(?:on|for|of)\s+([A-Z][\w'.-]*(?:\s+[A-Z][\w'.-]*){0,3})$/);
    if (nameMatch) out.name = nameMatch[1];
  } else {
    const nm = text.match(/([A-Z][\w'.-]*(?:\s+[A-Z][\w'.-]*){1,3})/);
    if (nm) out.name = nm[1];
    const addrRegex = /(\d+\s+[^,\n]+?,\s*[A-Za-z\s]+)(?:,\s*[A-Za-z\s]+)?/;
    const am = text.match(addrRegex);
    if (am) out.address = am[1];
  }
  return out;
}

// Reusable address component
function AddressLink({ address, preview = false, height = 180 }: { address: string; preview?: boolean; height?: number }) {
  if (!address) return null;
  return (
    <div className="space-y-1">
      <a
        href={mapsSearchURL(address)}
        target="_blank"
        rel="noreferrer"
        className="text-blue-600 underline break-words"
        title="Open in Google Maps"
      >
        {address}
      </a>
      {preview && (
        <div className="rounded border overflow-hidden">
          <iframe
            title={`map-${address}`}
            src={mapsEmbedURL(address)}
            width="100%"
            height={height}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
        </div>
      )}
    </div>
  );
}

// === Relationship Graph (enhanced) ===
function RelationshipGraph({
  nodes,
  links,
  onSelect,
}: {
  nodes: any[];
  links: any[];
  onSelect?: (n: any) => void;
}) {
  const nodeCanvasObject = (
    node: any,
    ctx: CanvasRenderingContext2D,
    globalScale: number
  ) => {
    const label = node.id;
    const fontSize = 12 / Math.sqrt(globalScale);
    const r = 5 + (node.group === "Person" ? 2 : 0);
    ctx.beginPath();
    ctx.arc(node.x, node.y, r, 0, 2 * Math.PI, false);
    ctx.fillStyle = node.color || "#6b7280";
    ctx.fill();
    ctx.font = `${fontSize}px sans-serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#111827";
    ctx.fillText(label, node.x + r + 3, node.y);
  };
  const linkCanvasObject = (
    link: any,
    ctx: CanvasRenderingContext2D,
    globalScale: number
  ) => {
    if (!link.label) return;
    const text = String(link.label).slice(0, 28);
    const midX = (link.source.x + link.target.x) / 2;
    const midY = (link.source.y + link.target.y) / 2;
    const fontSize = 10 / Math.sqrt(globalScale);
    ctx.font = `${fontSize}px sans-serif`;
    ctx.fillStyle = "#6b7280";
    ctx.fillText(text, midX, midY);
  };
  return (
    <div className="h-96 border rounded">
      <ForceGraph2D
        graphData={{ nodes, links }}
        nodeLabel={(n: any) => `${n.group || "Node"}: ${n.id}`}
        linkDirectionalArrowLength={4}
        linkDirectionalArrowRelPos={1}
        nodeAutoColorBy={(n: any) => n.group}
        onNodeClick={(node: any) => {
          onSelect?.(node);
          if (node.group === "Property" && node.id)
            window.open(mapsSearchURL(node.id), "_blank");
          if (node.group === "Email" && /@/.test(node.id))
            window.location.href = `mailto:${node.id}`;
          if (node.group === "Phone") window.location.href = `tel:${node.id}`;
          if (node.group === "Website" && /^https?:\/\//.test(node.id))
            window.open(node.id, "_blank");
        }}
        nodeCanvasObject={nodeCanvasObject as any}
        linkCanvasObject={linkCanvasObject as any}
      />
    </div>
  );
}

// === Link Explorer (with Import/Export & details) ===
function LinkExplorer({ nodes, links }: { nodes: any[]; links: any[] }) {
  const [selected, setSelected] = useState<any | null>(null);
  const [localNodes, setLocalNodes] = useState<any[]>(nodes);
  const [localLinks, setLocalLinks] = useState<any[]>(links);

  useEffect(() => {
    setLocalNodes(nodes);
    setLocalLinks(links);
  }, [nodes, links]);

  const exportJSON = () => {
    const payload = JSON.stringify(
      { nodes: localNodes, links: localLinks },
      null,
      2
    );
    const blob = new Blob([payload], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `graph-export-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importJSON = async (file: File) => {
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (!Array.isArray(data.nodes) || !Array.isArray(data.links))
        throw new Error("Invalid graph JSON");
      setLocalNodes(data.nodes);
      setLocalLinks(data.links);
      setSelected(null);
    } catch (e: any) {
      alert(`Import failed: ${e.message || e}`);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={exportJSON}>Export JSON</Button>
        <label className="inline-flex items-center gap-2 text-sm">
          <input
            type="file"
            accept="application/json"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) importJSON(f);
            }}
          />
        </label>
        <Button
          variant="secondary"
          onClick={() => {
            setLocalNodes(nodes);
            setLocalLinks(links);
            setSelected(null);
          }}
        >
          Reset to Derived
        </Button>
      </div>
      <div className="grid md:grid-cols-3 gap-4">
        <div className="md:col-span-2">
          <RelationshipGraph
            nodes={localNodes}
            links={localLinks}
            onSelect={setSelected}
          />
        </div>
        <div className="border rounded p-3 bg-white">
          <h3 className="font-semibold mb-2">Details</h3>
          {selected ? (
            <div className="space-y-2 text-sm">
              <div>
                <b>ID:</b> {selected.id}
              </div>
              <div>
                <b>Type:</b> {selected.group || "Unknown"}
              </div>
              {selected.group === "Property" && (
                <div>
                  <b>Address:</b> <AddressLink address={selected.id} />
                </div>
              )}
              {selected.group === "Website" && (
                <div>
                  <b>Open:</b>{" "}
                  <a
                    className="text-blue-600 underline"
                    href={selected.id}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {selected.id}
                  </a>
                </div>
              )}
              {selected.group === "Email" && (
                <div>
                  <b>Email:</b>{" "}
                  <a
                    className="text-blue-600 underline"
                    href={`mailto:${selected.id}`}
                  >
                    {selected.id}
                  </a>
                </div>
              )}
              {selected.group === "Phone" && (
                <div>
                  <b>Call:</b>{" "}
                  <a
                    className="text-blue-600 underline"
                    href={`tel:${selected.id}`}
                  >
                    {selected.id}
                  </a>
                </div>
              )}
            </div>
          ) : (
            <div className="text-gray-500 text-sm">
              Click a node in the graph to view details.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// === Chat Assistant ===
function ChatAssistant({
  open,
  onClose,
  onPrefill,
}: {
  open: boolean;
  onClose: () => void;
  onPrefill: (p: PrefillPayload) => void;
}) {
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<
    { role: "user" | "assistant"; text: string; payload?: PrefillPayload }[]
  >([
    {
      role: "assistant",
      text: 'Hi! Describe what you want to run. Example: "Run a tenant check on Jane Doe at 10 High St, Ballarat"',
    },
  ]);
  const send = () => {
    const txt = input.trim();
    if (!txt) return;
    const payload = parseCommand(txt);
    setMessages((m) => [
      ...m,
      { role: "user", text: txt },
      {
        role: "assistant",
        text:
          payload.name || payload.address || payload.purpose
            ? "I found these details. Apply them?"
            : "I could not confidently parse that.",
        payload,
      },
    ]);
    setInput("");
  };
  if (!open) return null;
  return (
    <div className="fixed inset-y-0 right-0 w-full sm:w-[420px] bg-white shadow-2xl border-l z-50 flex flex-col">
      <div className="p-3 border-b flex items-center justify-between">
        <h3 className="font-semibold">Assistant</h3>
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      </div>
      <div className="flex-1 overflow-auto p-3 space-y-3">
        {messages.map((m, i) => (
          <div
            key={i}
            className={m.role === "assistant" ? "text-gray-800" : "text-blue-900"}
          >
            <div className="text-xs uppercase tracking-wide mb-1">{m.role}</div>
            <div className="bg-gray-50 border rounded p-2 whitespace-pre-wrap">
              {m.text}
              {m.payload &&
                (m.payload.name || m.payload.address || m.payload.purpose) && (
                  <div className="mt-2 text-sm space-y-1">
                    {m.payload.name && (
                      <div>
                        <b>Name:</b> {m.payload.name}
                      </div>
                    )}
                    {m.payload.address && (
                      <div>
                        <b>Address:</b> <AddressLink address={m.payload.address} />
                      </div>
                    )}
                    {m.payload.purpose && (
                      <div>
                        <b>Purpose:</b> {m.payload.purpose}
                      </div>
                    )}
                    <Button className="mt-2" onClick={() => onPrefill(m.payload!)}>
                      Use these
                    </Button>
                  </div>
                )}
            </div>
          </div>
        ))}
      </div>
      <div className="p-3 border-t flex gap-2">
        <input
          className="border rounded p-2 flex-1"
          placeholder="Tell me what to run…"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") send();
          }}
        />
        <Button onClick={send}>Send</Button>
      </div>
    </div>
  );
}

// === Dummy data ===
const dummyCases: CaseRecord[] = [
  {
    id: 1,
    name: "Jane Doe",
    type: "Person",
    status: "Complete",
    address: "10 High St, Ballarat",
    emails: ["jane@example.com"],
    phones: ["0400123456"],
    websites: ["https://janedoe.com"],
  },
  {
    id: 2,
    name: "Acme Pty Ltd",
    type: "Business",
    status: "In Progress",
    address: "200 Collins St, Melbourne",
    emails: [],
    phones: [],
    websites: [],
  },
];

export default function App() {
  const [page, setPage] = useState("landing");
  const [cases, setCases] = useState<CaseRecord[]>(dummyCases);
  const [credits, setCredits] = useState(100);
  const [activity, setActivity] = useState<string[]>([]);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [prefill, setPrefill] = useState<PrefillPayload | undefined>(undefined);
  const [prefillNonce, setPrefillNonce] = useState(0);

  const addLog = (msg: string) =>
    setActivity((prev) => [
      `${new Date().toISOString()} — ${msg}`,
      ...prev,
    ].slice(0, 200));

  const applyPrefill = (p: PrefillPayload) => {
    setPrefill(p);
    setPrefillNonce((n) => n + 1);
    setAssistantOpen(false);
    setPage("search");
    addLog(`Assistant applied prefill → ${JSON.stringify(p)}`);
  };

  // Build nodes+links for RelationshipGraph dynamically from cases (with artifacts)
  const nodeMap = new Map<string, any>();
  const linkSet = new Set<string>();
  const linksArr: any[] = [];
  const addNode = (id: string, group: string, extra: any = {}) => {
    if (!id) return;
    if (!nodeMap.has(id)) nodeMap.set(id, { id, group, ...extra });
  };
  const addLink = (a: string, b: string, label?: string) => {
    if (!a || !b) return;
    const key = a < b ? `${a}::${b}` : `${b}::${a}`;
    if (linkSet.has(key)) return;
    linkSet.add(key);
    linksArr.push({ source: a, target: b, label });
  };
  cases.forEach((c) => {
    addNode(c.name, c.type);
    if (c.address) {
      addNode(c.address, "Property");
      addLink(c.name, c.address, "address");
    }
    (c.emails || []).forEach((e: string) => {
      addNode(e, "Email");
      addLink(c.name, e, "email");
    });
    (c.phones || []).forEach((p: string) => {
      addNode(p, "Phone");
      addLink(c.name, p, "phone");
    });
    (c.websites || []).forEach((w: string) => {
      addNode(w, "Website");
      addLink(c.name, w, "website");
    });
  });
  const nodes = Array.from(nodeMap.values());
  const links: any[] = linksArr;

  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="flex items-center justify-between bg-white shadow p-4">
        <h1 className="text-xl font-bold text-blue-700">Investigator Portal</h1>
        <div className="flex items-center gap-2">
          <Button onClick={() => setPage("landing")}>Home</Button>
          <Button onClick={() => setPage("dashboard")}>Dashboard</Button>
          <Button onClick={() => setPage("search")}>New Search</Button>
          <Button onClick={() => setPage("graph")}>Graph</Button>
          <Button onClick={() => setPage("links")}>Link Explorer</Button>
          <Button variant="secondary" onClick={() => setAssistantOpen(true)}>
            Assistant
          </Button>
        </div>
      </nav>
      <div className="bg-blue-50 text-blue-800 p-2 text-sm flex items-center justify-center gap-4">
        <span>
          Credits: <b>{credits}</b>
        </span>
      </div>
      <main className="p-6 space-y-6">
        {page === "landing" && <Landing setPage={setPage} />}
        {page === "dashboard" && <Dashboard cases={cases} setPage={setPage} />}
        {page === "search" && (
          <SearchWizard
            key={prefillNonce}
            setPage={setPage}
            credits={credits}
            setCredits={setCredits}
            addLog={addLog}
            addCase={(c: CaseRecord) =>
              setCases((prev) => [{ id: prev.length + 1, ...c }, ...prev])
            }
            defaultName={prefill?.name}
            defaultAddress={prefill?.address}
            defaultPurpose={prefill?.purpose}
          />
        )}
        {page === "graph" && (
          <div className="max-w-5xl mx-auto space-y-3">
            <h2 className="text-xl font-semibold">Relationship Graph</h2>
            <RelationshipGraph nodes={nodes} links={links} />
            <GraphLegend />
          </div>
        )}
        {page === "links" && (
          <div className="max-w-5xl mx-auto space-y-3">
            <h2 className="text-xl font-semibold">Link Explorer</h2>
            <LinkExplorer nodes={nodes} links={links} />
          </div>
        )}
        <ActivityLog items={activity} />
      </main>
      <ChatAssistant
        open={assistantOpen}
        onClose={() => setAssistantOpen(false)}
        onPrefill={applyPrefill}
      />
    </div>
  );
}

function Landing({ setPage }: { setPage: (p: string) => void }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="max-w-3xl mx-auto text-center"
    >
      <h2 className="text-3xl font-bold mb-4">Background Check Services</h2>
      <p className="text-gray-600 mb-6">
        Run professional background checks and build live profiles with linked
        data.
      </p>
      <Button onClick={() => setPage("dashboard")}>Get Started</Button>
    </motion.div>
  );
}

function Dashboard({ cases, setPage }: { cases: CaseRecord[]; setPage: (p: string) => void }) {
  return (
    <div className="grid gap-4 max-w-4xl mx-auto">
      <h2 className="text-2xl font-semibold mb-2">Your Cases</h2>
      {cases.map((c) => (
        <Card key={c.id} className="hover:shadow cursor-pointer" onClick={() => setPage("graph")}>
          <CardContent className="p-4 flex justify-between">
            <div>
              <h3 className="font-bold">{c.name}</h3>
              <p className="text-sm text-gray-600">{c.type}</p>
              {c.address && <AddressLink address={c.address} preview={true} />}
            </div>
            <span className="text-sm text-blue-600">{c.status}</span>
          </CardContent>
        </Card>
      ))}
      <Button onClick={() => setPage("search")}>+ New Search</Button>
    </div>
  );
}

function SearchWizard({
  addCase,
  setPage,
  credits,
  setCredits,
  addLog,
  defaultName,
  defaultAddress,
  defaultPurpose,
}: {
  addCase: (c: CaseRecord) => void;
  setPage: (p: string) => void;
  credits: number;
  setCredits: (n: number) => void;
  addLog: (m: string) => void;
  defaultName?: string;
  defaultAddress?: string;
  defaultPurpose?: string;
}) {
  const [address, setAddress] = useState(defaultAddress || "");
  const [name, setName] = useState(defaultName || "");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [website, setWebsite] = useState("");
  const [purpose, setPurpose] = useState(defaultPurpose || "Due Diligence");

  const price = 12;
  const canRun = credits >= price;

  useEffect(() => {
    if (defaultPurpose) addLog(`Purpose suggested: ${defaultPurpose}`);
  }, []);

  return (
    <div className="max-w-xl mx-auto space-y-4">
      <h2 className="text-xl font-bold">New Search Wizard</h2>
      {purpose && (
        <div className="text-sm text-gray-700">
          Purpose: <b>{purpose}</b>
        </div>
      )}
      <label className="block">
        <span className="text-sm text-gray-700">Subject Name</span>
        <input
          type="text"
          className="border p-2 w-full rounded"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Jane Doe / Acme Pty Ltd"
        />
      </label>
      <label className="block">
        <span className="text-sm text-gray-700">Property Address</span>
        <input
          type="text"
          className="border p-2 w-full rounded"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="10 High St, Ballarat"
        />
      </label>
      {address && <AddressLink address={address} preview={true} />}
      <div className="grid sm:grid-cols-3 gap-3">
        <label className="block">
          <span className="text-sm text-gray-700">Email</span>
          <input
            type="email"
            className="border p-2 w-full rounded"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="jane@example.com"
          />
        </label>
        <label className="block">
          <span className="text-sm text-gray-700">Phone</span>
          <input
            type="tel"
            className="border p-2 w-full rounded"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="0400 123 456"
          />
        </label>
        <label className="block">
          <span className="text-sm text-gray-700">Website</span>
          <input
            type="url"
            className="border p-2 w-full rounded"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            placeholder="https://example.com"
          />
        </label>
      </div>
      <div className="flex items-center justify-between">
        <div className="text-sm text-gray-700">
          Price: ${price} · Credits: {credits}
        </div>
        <div className="space-x-2">
          <Button variant="secondary" onClick={() => setPage("dashboard")}>
            Cancel
          </Button>
          <Button
            disabled={!canRun}
            onClick={() => {
              if (!canRun) return;
              setCredits(credits - price);
              addLog(`Search run for ${name || "(no name)"} at ${address || "(no address)"}`);
              const newCase: CaseRecord = {
                id: -1,
                name: name || address || "New Case",
                type: address ? "Property" : "Person",
                status: "In Progress",
                address,
                emails: email ? [email] : [],
                phones: phone ? [phone] : [],
                websites: website ? [website] : [],
              };
              addCase(newCase);
              setPage("dashboard");
            }}
          >
            Run Search
          </Button>
        </div>
      </div>
      {!canRun && (
        <div className="text-sm text-amber-600">
          Need sufficient credits to run.
        </div>
      )}
    </div>
  );
}

function GraphLegend() {
  const items = [
    { t: "Person", d: "Individual subject" },
    { t: "Business", d: "Company or org" },
    { t: "Property", d: "Address or parcel" },
    { t: "Email", d: "Email address (mailto)" },
    { t: "Phone", d: "Phone (tap-to-call)" },
    { t: "Website", d: "External URL" },
  ];
  return (
    <div className="text-sm text-gray-700">
      <div className="font-semibold mb-1">Legend</div>
      <ul className="grid sm:grid-cols-2 md:grid-cols-3 gap-x-6 list-disc pl-6">
        {items.map((i) => (
          <li key={i.t}>
            <b>{i.t}</b>: {i.d}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ActivityLog({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="max-w-5xl mx-auto">
      <h3 className="font-semibold mb-2">Activity</h3>
      <ul className="text-xs text-gray-600 space-y-1">
        {items.map((i, idx) => (
          <li key={idx}>{i}</li>
        ))}
      </ul>
    </div>
  );
}

export default App;
