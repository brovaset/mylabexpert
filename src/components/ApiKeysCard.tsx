import { useEffect, useState } from "react";
import { Copy, KeyRound, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

type ApiKey = { id: string; name: string; key_prefix: string; created_at: string; last_used_at: string | null };

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

function generateKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(40));
  return "mylex_" + Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

async function sha256Hex(text: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

const ApiKeysCard = ({ userId }: { userId: string }) => {
  const { toast } = useToast();
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [newKey, setNewKey] = useState<string | null>(null);

  const load = async () => {
    const { data } = await supabase
      .from("api_keys")
      .select("id, name, key_prefix, created_at, last_used_at")
      .is("revoked_at", null)
      .order("created_at", { ascending: false });
    setKeys(data ?? []);
  };

  useEffect(() => { load(); }, []);

  const create = async () => {
    setCreating(true);
    const key = generateKey();
    const { error } = await supabase.from("api_keys").insert({
      user_id: userId,
      name: name.trim().slice(0, 60) || "API key",
      key_prefix: key.slice(0, 12),
      key_hash: await sha256Hex(key),
    });
    setCreating(false);
    if (error) {
      toast({ title: "Could not create key", description: error.message, variant: "destructive" });
      return;
    }
    setNewKey(key);
    setName("");
    load();
  };

  const revoke = async (id: string) => {
    const { error } = await supabase.from("api_keys").update({ revoked_at: new Date().toISOString() }).eq("id", id);
    if (error) toast({ title: "Could not revoke key", description: error.message, variant: "destructive" });
    else { toast({ title: "Key revoked" }); load(); }
  };

  return (
    <div className="border-t mt-12 pt-8 space-y-4">
      <div>
        <h2 className="text-xl font-bold flex items-center gap-2"><KeyRound className="w-5 h-5" /> API Keys</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Let other apps send lab reports to MyLEx for analysis. Send the key in the <code>x-api-key</code> header.
        </p>
      </div>

      {newKey && (
        <div className="rounded-2xl border border-primary/40 bg-primary/5 p-4 space-y-2">
          <p className="text-sm font-semibold">Copy your key now — you won't be able to see it again.</p>
          <div className="flex gap-2">
            <Input readOnly value={newKey} className="font-mono text-sm" />
            <Button type="button" variant="outline" onClick={() => { navigator.clipboard.writeText(newKey); toast({ title: "Copied" }); }}>
              <Copy className="w-4 h-4" />
            </Button>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={() => setNewKey(null)}>Done</Button>
        </div>
      )}

      <div className="flex gap-2 items-end">
        <div className="flex-1 space-y-2">
          <Label htmlFor="api-key-name">Key name</Label>
          <Input id="api-key-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Clinic integration" maxLength={60} />
        </div>
        <Button type="button" onClick={create} disabled={creating} className="rounded-full">
          {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : "Create key"}
        </Button>
      </div>

      <ul className="space-y-2">
        {keys.map((k) => (
          <li key={k.id} className="flex items-center justify-between rounded-2xl border p-3">
            <div className="min-w-0">
              <p className="font-medium truncate">{k.name}</p>
              <p className="text-xs text-muted-foreground font-mono">
                {k.key_prefix}… · {k.last_used_at ? `last used ${new Date(k.last_used_at).toLocaleDateString()}` : "never used"}
              </p>
            </div>
            <Button type="button" variant="ghost" size="icon" aria-label={`Revoke ${k.name}`} onClick={() => revoke(k.id)}>
              <Trash2 className="w-4 h-4 text-destructive" />
            </Button>
          </li>
        ))}
        {keys.length === 0 && <p className="text-sm text-muted-foreground">No active keys.</p>}
      </ul>
    </div>
  );
};

export default ApiKeysCard;
