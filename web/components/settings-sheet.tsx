"use client";

import { useState, type FormEvent } from "react";
import { Eye, EyeOff, KeyRound, Settings as SettingsIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useHealth } from "@/lib/data";
import { keyStorage, modelStorage, readSession, writeSession } from "@/lib/session";

const models = ["openai/gpt-4o-mini", "anthropic/claude-sonnet-4-5", "gemini/gemini-2.5-flash", "groq/llama-3.3-70b-versatile"];

export function SettingsSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon-lg" className="sm:w-auto sm:px-3" aria-label="Settings"><SettingsIcon aria-hidden="true" /><span className="hidden sm:inline">Settings</span></Button>
      </SheetTrigger>
      <SheetContent className="w-full gap-6 overflow-y-auto sm:max-w-md">
        <SheetHeader className="border-b px-6 pt-7 pr-14 pb-5">
          <SheetTitle className="text-2xl font-medium tracking-[-.02em]">Settings</SheetTitle>
          <SheetDescription>Configure the language model for your underwriting runs.</SheetDescription>
        </SheetHeader>
        {open && <SettingsForm />}
      </SheetContent>
    </Sheet>
  );
}

function SettingsForm() {
  const health = useHealth();
  const [saved, setSaved] = useState(() => ({ model: readSession(modelStorage), key: Boolean(readSession(keyStorage)) }));
  const [model, setModel] = useState(saved.model);
  const [key, setKey] = useState(() => readSession(keyStorage));
  const [visible, setVisible] = useState(false);
  const [message, setMessage] = useState("");
  const [invalid, setInvalid] = useState(false);

  const status = saved.key && saved.model
    ? `Using your key (${saved.model})`
    : health.data?.data.llm_server_default ? "Using the server default"
    : health.isLoading ? "Checking LLM configuration" : "No LLM configured";

  function save(event: FormEvent) {
    event.preventDefault();
    const nextModel = model.trim();
    const nextKey = key.trim();
    if ((nextModel && !/^[^\s/]+\/\S+$/.test(nextModel)) || (nextKey && !nextModel)) {
      setInvalid(true);
      setMessage("Enter a model in provider/model format.");
      document.getElementById("llm-model")?.focus();
      return;
    }
    if (!writeSession(modelStorage, nextModel) || !writeSession(keyStorage, nextKey)) {
      setInvalid(true);
      setMessage("Your browser is blocking session storage.");
      return;
    }
    setSaved({ model: nextModel, key: Boolean(nextKey) });
    setModel(nextModel);
    setKey(nextKey);
    setInvalid(false);
    setMessage("Settings saved.");
  }

  function forget() {
    if (!writeSession(keyStorage, "")) {
      setInvalid(true);
      setMessage("Your browser is blocking session storage.");
      return;
    }
    setSaved((current) => ({ ...current, key: false }));
    setKey("");
    setVisible(false);
    setInvalid(false);
    setMessage("Key forgotten.");
  }

  return (
    <form className="flex flex-col gap-6 px-6 pb-6" onSubmit={save} autoComplete="off">
      <div className="flex min-w-0 items-center gap-2 rounded-lg bg-secondary px-3 py-2.5 text-sm text-secondary-foreground" role="status">
        <KeyRound className="size-4 shrink-0" aria-hidden="true" />
        <span className="break-all">{status}</span>
      </div>
      <FieldGroup className="gap-5">
        <Field>
          <FieldLabel htmlFor="llm-model">Provider and model</FieldLabel>
          <Input id="llm-model" value={model} onChange={(event) => setModel(event.target.value)}
            placeholder="openai/gpt-4o-mini" list="llm-models" autoComplete="off" spellCheck={false} className="h-10"
            aria-invalid={invalid && Boolean(message.startsWith("Enter"))} aria-describedby={invalid ? "settings-feedback" : undefined} />
          <datalist id="llm-models">{models.map((value) => <option key={value} value={value} />)}</datalist>
        </Field>
        <Field>
          <FieldLabel htmlFor="llm-key">API key</FieldLabel>
          <div className="flex items-center gap-2">
            <Input id="llm-key" type={visible ? "text" : "password"} value={key} onChange={(event) => setKey(event.target.value)}
              className="h-10" autoComplete="off" spellCheck={false} aria-describedby="llm-key-help" />
            <Button type="button" variant="outline" size="icon-lg" aria-label={visible ? "Hide key" : "Show key"} onClick={() => setVisible(!visible)}>
              {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
            </Button>
          </div>
          <FieldDescription id="llm-key-help">Your key stays in this browser tab and is sent only with your requests. Assay never stores it.</FieldDescription>
        </Field>
      </FieldGroup>
      <div className="flex flex-wrap gap-2">
        <Button size="lg" type="submit">Save settings</Button>
        <Button size="lg" type="button" variant="ghost" onClick={forget} disabled={!saved.key && !key}>Forget key</Button>
      </div>
      {message && <p id="settings-feedback" role={invalid ? "alert" : "status"} className={invalid ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{message}</p>}
    </form>
  );
}
