"use client";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { FileUp, ImagePlus, Plus, Sparkles, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { DashboardPage, Loading } from "@/components/dashboard/dashboard-layout";
import { Busy, Panel, btn } from "@/components/kit";
import { LocationAutocomplete } from "@/components/location-autocomplete";
import { Flat } from "@/components/objects/flat";
import o from "@/components/objects/objects.module.css";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { uploadProductFileToR2 } from "@/lib/api/upload";
import { useAuth } from "@/lib/auth/auth-context";
import { type Kind, naira, place, shapeOf, typeLabel } from "@/lib/product";
import { cn, getImageUrl } from "@/lib/utils";

interface TicketType {
  id: number;
  name: string;
  color: string;
  price: number;
  quantity: number;
}

// Quick-pick names. Tapping one fills the name box — the seller can type
// anything instead ("Table for 2", "Gold", "Twitter"), because ticket names
// belong to the event, not to a shared list.
const TICKET_NAME_PRESETS = [
  { label: "Regular", color: "#5465FF" },
  { label: "VIP", color: "#F7B500" },
  { label: "Early Bird", color: "#00B42A" },
  { label: "Table", color: "#9333EA" },
];

// Sellers list ebooks (PDF / DOCX), audio (MP3) and event tickets.
// The backend still accepts the older types (zip, video, png) so existing
// products keep working. They're just no longer offered for new listings.
const PRODUCT_TYPES = [
  { value: "event", label: "Event tickets" },
  { value: "pdf", label: "eBook (PDF)" },
  { value: "docx", label: "eBook (Word)" },
  { value: "mp3", label: "Audio (MP3)" },
];

// What fits each object best, so covers are not cropped or padded.
const COVER_TIP: Record<Kind, string> = {
  ticket: "A tall picture fits best, like a 1080 × 1350 flyer.",
  book: "A tall picture fits best, like 1000 × 1500.",
  disc: "A square picture fits best, like 1000 × 1000.",
  card: "A tall picture fits best, like 1080 × 1350.",
};

const ACCEPT: Record<string, string> = { pdf: ".pdf", docx: ".docx", mp3: ".mp3,audio/mpeg" };

/** The date in this device's own time zone, matching the time shown beside it. */
const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function Part({ title, lead, children }: { title: string; lead?: string; children: React.ReactNode }) {
  return (
    <Panel>
      <h2 className="text-2xl font-extrabold leading-tight tracking-[-0.035em] text-ink sm:text-3xl">{title}</h2>
      {lead && <p className="mt-1.5 text-lg text-body">{lead}</p>}
      <div className="mt-6 space-y-6">{children}</div>
    </Panel>
  );
}

const Optional = () => <span className="font-normal text-body">(optional)</span>;

function ProductForm() {
  const { isAuthenticated } = useAuth();
  const router = useRouter();
  const editId = useSearchParams().get("edit"); // product ID when editing
  const isEditing = !!editId;

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [productType, setProductType] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [coverImage, setCoverImage] = useState<File | null>(null);
  const [coverImagePreview, setCoverImagePreview] = useState<string | null>(null);
  const [existingCoverUrl, setExistingCoverUrl] = useState<string | null>(null);

  const [eventDate, setEventDate] = useState("");
  const [eventTime, setEventTime] = useState("");
  const [eventEndDate, setEventEndDate] = useState("");
  const [eventEndTime, setEventEndTime] = useState("");
  const [venueName, setVenueName] = useState("");
  const [location, setLocation] = useState("");
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [speakers, setSpeakers] = useState("");

  const [newTicketName, setNewTicketName] = useState("");
  const [ticketTypes, setTicketTypes] = useState<TicketType[]>([]);
  const [newTicketPrice, setNewTicketPrice] = useState("");
  const [newTicketQuantity, setNewTicketQuantity] = useState("");

  const [fetchingProduct, setFetchingProduct] = useState(isEditing);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGeneratingDescription, setIsGeneratingDescription] = useState(false);
  const [uploadPct, setUploadPct] = useState<number | null>(null);

  useEffect(() => {
    if (isAuthenticated && isEditing) fetchProductForEdit();
    // Only when we learn who is signed in, or a different product is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, editId]);

  const fetchProductForEdit = async () => {
    try {
      setFetchingProduct(true);
      // The owner-scoped endpoint, not the public one. A draft is hidden from
      // the public detail route by design, so loading your own unpublished
      // product for editing has to go through the authenticated path.
      const res = await fetch(`/api/seller/products/${editId}`);
      if (!res.ok) {
        throw new Error(
          res.status === 404
            ? "Product not found, or it isn't yours to edit."
            : "Failed to fetch product"
        );
      }
      const data = await res.json();

      setTitle(data.title || "");
      setDescription(data.description || "");
      setPrice(data.price?.toString() || "");
      setProductType(data.product_type || "event");

      if (data.cover_image) {
        setExistingCoverUrl(data.cover_image);
        setCoverImagePreview(data.cover_image);
      }

      if (data.event_date) {
        const dt = new Date(data.event_date);
        setEventDate(localDay(dt));
        setEventTime(dt.toTimeString().slice(0, 5));
      }
      if (data.event_end_date) {
        const dt = new Date(data.event_end_date);
        setEventEndDate(localDay(dt));
        setEventEndTime(dt.toTimeString().slice(0, 5));
      }
      setVenueName(data.venue_name || "");
      setLocation(data.location || "");
      setLatitude(data.latitude != null ? Number(data.latitude) : null);
      setLongitude(data.longitude != null ? Number(data.longitude) : null);
      setSpeakers(data.speakers || "");

      // Pre-fill ticket categories when editing. display_name already resolves
      // old generated names ("VIP_a3f9c2b1") back to something readable.
      if (data.ticket_tiers && Array.isArray(data.ticket_tiers)) {
        const mapped: TicketType[] = data.ticket_tiers.map((t: any) => ({
          id: t.id,
          name: t.display_name || t.category?.name || t.name || "Ticket",
          color: t.color || t.category?.color || "#5465FF",
          price: Number(t.price),
          quantity: t.quantity_available ?? t.quantity ?? 0,
        }));
        setTicketTypes(mapped);
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to load product");
    } finally {
      setFetchingProduct(false);
    }
  };

  const handleCoverImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!f.type.startsWith("image/")) { toast.error("Please select a valid image file"); return; }
    if (f.size > 500 * 1024) { toast.error("Cover image too large. Max 500KB"); return; }
    setCoverImage(f);
    const reader = new FileReader();
    reader.onloadend = () => setCoverImagePreview(reader.result as string);
    reader.readAsDataURL(f);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 50 * 1024 * 1024) { toast.error("File too large. Max 50MB"); return; }
    setFile(f);
  };

  const addTicketType = () => {
    const name = newTicketName.trim();
    if (!name || !newTicketPrice || !newTicketQuantity) {
      toast.error("Enter a name, price and quantity");
      return;
    }
    if (ticketTypes.some((t) => t.name.toLowerCase() === name.toLowerCase())) {
      toast.error(`You already have a ticket called "${name}"`);
      return;
    }
    const p = parseFloat(newTicketPrice);
    const q = parseInt(newTicketQuantity);
    if (!(p > 0) || !(q > 0)) { toast.error("Price and quantity must be more than 0"); return; }

    const preset = TICKET_NAME_PRESETS.find(
      (x) => x.label.toLowerCase() === name.toLowerCase()
    );
    setTicketTypes([
      ...ticketTypes,
      { id: Date.now(), name, color: preset?.color || "#5465FF", price: p, quantity: q },
    ]);
    setNewTicketName("");
    setNewTicketPrice("");
    setNewTicketQuantity("");
  };

  const removeTicketType = (id: number) => {
    setTicketTypes(ticketTypes.filter((t) => t.id !== id));
  };

  const validateForm = () => {
    if (!productType) { toast.error("Pick what you are selling"); return false; }
    if (!title.trim()) { toast.error("Give it a name"); return false; }
    if (!isEditing && !coverImage) { toast.error("Add a cover picture"); return false; }
    if (productType === "event") {
      if (!eventDate || !eventTime) { toast.error("Add the date and start time"); return false; }
      if (ticketTypes.length === 0) {
        toast.error(newTicketName.trim() ? "Press Add ticket to save the one you typed" : "Add at least one kind of ticket");
        return false;
      }
      const start = new Date(`${eventDate}T${eventTime}`);
      if (start <= new Date()) { toast.error("Event date must be in the future"); return false; }
      if (!!eventEndDate !== !!eventEndTime) { toast.error("Add both the end date and the end time, or neither"); return false; }
      if (eventEndDate && new Date(`${eventEndDate}T${eventEndTime}`) <= start) { toast.error("The event ends before it starts. Check the end date."); return false; }
    } else if (!isEditing && !file) {
      toast.error("Add the file buyers will get");
      return false;
    }
    return true;
  };

  const handleGenerateDescription = async () => {
    if (!title.trim() || isGeneratingDescription) {
      toast.error("Enter a product title first");
      return;
    }

    setIsGeneratingDescription(true);
    try {
      const res = await fetch("/api/seller/products/generate-description", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          // Empty until the seller picks one, so nothing is described as the
          // wrong kind of thing.
          product_type: productType,
          price: price || "0",
          // Whatever the seller has already written. Sent as the brief so the
          // model polishes their words instead of inventing from a title —
          // for an eBook or audio file it's the only real detail it gets.
          notes: description.trim(),
          event_date: eventDate && eventTime ? `${eventDate}T${eventTime}` : "",
          event_end_date: eventEndDate && eventEndTime ? `${eventEndDate}T${eventEndTime}` : "",
          venue_name: venueName.trim(),
          location: location.trim(),
          speakers: speakers.trim(),
          ticket_types: ticketTypes.map((ticket) => ({
            name: ticket.name,
            price: ticket.price,
            quantity: ticket.quantity,
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Failed to generate description");
      setDescription(data.description || "");
      toast.success("Description generated");
    } catch (err: any) {
      toast.error(err.message || "Failed to generate description");
    } finally {
      setIsGeneratingDescription(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm() || isSubmitting) return;
    setIsSubmitting(true);

    try {
      const formData = new FormData();
      formData.append("title", title.trim());
      formData.append("description", description.trim());
      formData.append("description_html", description.trim());
      formData.append("price", price || "0");
      formData.append("product_type", productType);

      if (productType === "event") {
        const dt = new Date(`${eventDate}T${eventTime}`);
        if (isNaN(dt.getTime())) { toast.error("Invalid date/time format"); return; }
        formData.append("event_date", dt.toISOString());
        if (eventEndDate && eventEndTime) {
          const dtEnd = new Date(`${eventEndDate}T${eventEndTime}`);
          if (!isNaN(dtEnd.getTime())) formData.append("event_end_date", dtEnd.toISOString());
        }
        if (venueName.trim()) formData.append("venue_name", venueName.trim());
        if (location.trim()) formData.append("location", location.trim());
        // toFixed(6), not String() — the database column holds exactly 6
        // decimal places, and a bare String() can't guarantee that even for
        // an already-rounded number (binary floating point doesn't always
        // round-trip a "clean" decimal to the shortest matching string).
        if (latitude !== null) formData.append("latitude", latitude.toFixed(6));
        if (longitude !== null) formData.append("longitude", longitude.toFixed(6));
        if (speakers.trim()) formData.append("speakers", speakers.trim());
        formData.append(
          "ticket_types",
          JSON.stringify(ticketTypes.map((t) => ({
            name: t.name,
            color: t.color,
            price: t.price,
            quantity: t.quantity,
          })))
        );
      } else if (file) {
        // Upload the file straight to R2 (bypasses the 4.5MB proxy limit) and
        // send only its key. Falls back to a normal upload when R2 isn't
        // configured on the server (local dev / small files).
        setUploadPct(0);
        const key = await uploadProductFileToR2(file, productType, setUploadPct);
        setUploadPct(null);
        if (key) formData.append("file_key", key);
        else formData.append("file", file);
      }

      if (coverImage) formData.append("cover_image", coverImage);

      const url = isEditing ? `/api/seller/products/${editId}` : "/api/seller/products";
      const method = isEditing ? "PATCH" : "POST";

      const res = await fetch(url, { method, body: formData });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || (isEditing ? "Failed to update product" : "Failed to create product"));
      }

      toast.success(isEditing ? "Saved" : "It's on sale");
      router.push("/dashboard/seller/inventory");
    } catch (err: any) {
      toast.error(err.message || "Something went wrong");
    } finally {
      setIsSubmitting(false);
      setUploadPct(null);
    }
  };

  const isEvent = productType === "event";
  const shape = shapeOf(productType || "event");
  const types = isEditing && productType && !PRODUCT_TYPES.some((t) => t.value === productType)
    ? [...PRODUCT_TYPES, { value: productType, label: typeLabel(productType) }]
    : PRODUCT_TYPES;
  const seats = ticketTypes.reduce((n, t) => n + t.quantity, 0);
  const value = ticketTypes.reduce((n, t) => n + t.price * t.quantity, 0);
  const today = localDay(new Date());
  const when = eventDate && eventTime
    ? new Date(`${eventDate}T${eventTime}`).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true })
    : null;
  const lowest = isEvent ? (ticketTypes.length ? Math.min(...ticketTypes.map((t) => t.price)) : null) : price ? Number(price) : null;

  const save = (
    <button type="submit" disabled={isSubmitting} className={cn(btn({ size: "lg" }), "w-full")}>
      <Busy on={isSubmitting} label={uploadPct !== null ? `Uploading ${uploadPct}%` : "Saving"}>{isEditing ? "Save changes" : "Put it on sale"}</Busy>
    </button>
  );

  return (
    <DashboardPage role="seller" title={isEditing ? "Edit product" : "Add a product"} back={{ href: "/dashboard/seller/inventory", label: "Products" }}>
      {fetchingProduct ? <Loading rows={5} /> : (
        <form onSubmit={handleSubmit} className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <div className="space-y-5">
            <Part title="What are you selling?">
              <div role="radiogroup" aria-label="Kind of product" className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {types.map((t) => {
                  const on = productType === t.value;
                  return (
                    <button
                      key={t.value} type="button" role="radio" aria-checked={on}
                      onClick={() => { setProductType(t.value); if (t.value !== productType) setFile(null); }}
                      className={cn("flex flex-col items-center gap-3 rounded-[20px] border-2 px-2 pb-4 pt-5 font-bold leading-tight transition-colors", on ? "border-brand-500 bg-brand-soft text-accent-link" : "border-line-strong text-ink hover:border-brand-300")}
                    >
                      <span className={cn(o.slot, "h-24 w-24")} aria-hidden="true"><Flat art={{ title: "", cover: null }} shape={shapeOf(t.value)} /></span>
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </Part>

            <Part title="The basics">
              <div>
                <Label htmlFor="title" className="mb-2">Name</Label>
                <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={isEvent ? "Name of the event" : "Name of the product"} />
              </div>
              {!isEvent && (
                <div>
                  <Label htmlFor="price" className="mb-2">Price in naira</Label>
                  <Input id="price" type="number" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0 for free" step="0.01" min="0" />
                  {Number(price) > 0 && <p className="mt-2 text-body">You get {naira(Number(price) * 0.96)} per sale, after Darra&apos;s 4%.</p>}
                </div>
              )}
              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
                  <Label htmlFor="description">Description</Label>
                  <button type="button" onClick={handleGenerateDescription} disabled={isGeneratingDescription || !title.trim()} className={btn({ tone: "soft", size: "sm" })}>
                    <Busy on={isGeneratingDescription} label="Writing"><Sparkles /> {description.trim() ? "Rewrite with AI" : "Write it with AI"}</Busy>
                  </button>
                </div>
                <Textarea id="description" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What is it, and who is it for?" rows={5} />
                <p className="mt-2 text-body">{!title.trim() ? "Add a name first to use AI." : description.trim() ? "AI rewrites what you have, keeping your facts. Read it before you save." : "AI only knows what you type here, so read it before you save."}</p>
              </div>
            </Part>

            {isEvent && (
              <>
                <Part title="When and where">
                  <div className="grid grid-cols-2 items-end gap-4">
                    <div><Label htmlFor="eventDate" className="mb-2">Date</Label><Input id="eventDate" type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} min={today} /></div>
                    <div><Label htmlFor="eventTime" className="mb-2">Starts</Label><Input id="eventTime" type="time" value={eventTime} onChange={(e) => setEventTime(e.target.value)} /></div>
                    <div><Label htmlFor="eventEndDate" className="mb-2 flex-wrap">End date <Optional /></Label><Input id="eventEndDate" type="date" value={eventEndDate} onChange={(e) => setEventEndDate(e.target.value)} min={eventDate || today} /></div>
                    <div><Label htmlFor="eventEndTime" className="mb-2 flex-wrap">Ends <Optional /></Label><Input id="eventEndTime" type="time" value={eventEndTime} onChange={(e) => setEventEndTime(e.target.value)} /></div>
                  </div>
                  <div><Label htmlFor="venueName" className="mb-2">Venue</Label><Input id="venueName" value={venueName} onChange={(e) => setVenueName(e.target.value)} placeholder="Name of the hall or place" /></div>
                  <LocationAutocomplete value={location} latitude={latitude} longitude={longitude} onChange={(loc, lat, lon) => { setLocation(loc); setLatitude(lat); setLongitude(lon); }} />
                  <div>
                    <Label htmlFor="speakers" className="mb-2">Speakers or guests <Optional /></Label>
                    <Textarea id="speakers" value={speakers} onChange={(e) => setSpeakers(e.target.value)} placeholder="One name on each line" rows={3} />
                  </div>
                </Part>

                <Part title="Tickets" lead={ticketTypes.length ? `${seats.toLocaleString("en-NG")} ${seats === 1 ? "seat" : "seats"}, worth ${naira(value)} if they all sell` : "Add each kind of ticket you want to sell."}>
                  {ticketTypes.length > 0 && (
                    <ul className="border-t-2 border-line-strong">
                      {ticketTypes.map((t) => (
                        <li key={t.id} className="flex items-center justify-between gap-4 border-b-2 border-line-strong py-4">
                          <div className="min-w-0">
                            <p className="text-xl font-bold leading-tight text-ink [overflow-wrap:anywhere]">{t.name}</p>
                            <p className="mt-0.5 text-body">{t.quantity.toLocaleString("en-NG")} to sell</p>
                          </div>
                          <div className="flex shrink-0 items-center gap-3">
                            <p className="text-xl font-extrabold tabular-nums text-ink">{naira(t.price)}</p>
                            <button type="button" onClick={() => removeTicketType(t.id)} aria-label={`Remove ${t.name}`} className={btn({ tone: "danger", size: "icon" })}><Trash2 /></button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="space-y-4 rounded-[20px] bg-brand-soft p-4 sm:p-5">
                    <div>
                      <Label htmlFor="ticketName" className="mb-2">Ticket name</Label>
                      <Input id="ticketName" value={newTicketName} onChange={(e) => setNewTicketName(e.target.value)} maxLength={100} placeholder="Regular, VIP, Table for 2…" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTicketType(); } }} />
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        {TICKET_NAME_PRESETS.map((p) => (
                          <button key={p.label} type="button" onClick={() => setNewTicketName(p.label)} className="min-h-10 rounded-full bg-surface px-4 font-bold text-ink hover:bg-brand-500 hover:text-white">{p.label}</button>
                        ))}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div><Label htmlFor="ticketPrice" className="mb-2">Price (₦)</Label><Input id="ticketPrice" type="number" inputMode="decimal" min="0" step="0.01" value={newTicketPrice} onChange={(e) => setNewTicketPrice(e.target.value)} /></div>
                      <div><Label htmlFor="ticketQuantity" className="mb-2">How many</Label><Input id="ticketQuantity" type="number" inputMode="numeric" min="1" value={newTicketQuantity} onChange={(e) => setNewTicketQuantity(e.target.value)} /></div>
                    </div>
                    <button type="button" onClick={addTicketType} disabled={!newTicketName.trim() || !newTicketPrice || !newTicketQuantity} className={btn()}><Plus /> Add ticket</button>
                  </div>
                </Part>
              </>
            )}

            <Part title="Cover picture" lead={`${COVER_TIP[shape]} Up to 500 KB.`}>
              <div className="flex flex-wrap items-center gap-3">
                <label className={btn({ tone: coverImagePreview ? "soft" : "blue" })}>
                  <ImagePlus /> {coverImagePreview ? "Change picture" : "Add a picture"}
                  <input type="file" accept="image/*" onChange={(e) => { handleCoverImageChange(e); e.target.value = ""; }} className="sr-only" />
                </label>
                {coverImage && (
                  <button type="button" onClick={() => { setCoverImage(null); setCoverImagePreview(existingCoverUrl); }} className={btn({ tone: "quiet" })}>Undo</button>
                )}
              </div>
            </Part>

            {!isEvent && productType && (
              <Part title="The file" lead={isEditing ? "Leave this alone to keep the file buyers already get." : "What buyers download after they pay. Up to 50 MB."}>
                {file ? (
                  <div className="flex items-center justify-between gap-4 rounded-[20px] bg-brand-soft py-3 pl-5 pr-3">
                    <div className="min-w-0">
                      <p className="truncate text-lg font-bold text-ink">{file.name}</p>
                      <p className="text-body">{(file.size / (1024 * 1024)).toFixed(2)} MB</p>
                    </div>
                    <button type="button" onClick={() => setFile(null)} aria-label="Remove the file" className={btn({ tone: "quiet", size: "icon" })}><X /></button>
                  </div>
                ) : (
                  <label className={btn({ tone: isEditing ? "soft" : "blue" })}>
                    <FileUp /> {isEditing ? "Replace the file" : "Choose the file"}
                    <input type="file" accept={ACCEPT[productType] ?? "*"} onChange={(e) => { handleFileChange(e); e.target.value = ""; }} className="sr-only" />
                  </label>
                )}
              </Part>
            )}
          </div>

          {/* What buyers will see, as it is filled in. */}
          <aside className="rounded-[28px] bg-brand-600 p-6 text-white sm:p-8 xl:sticky xl:top-10">
            <div className={cn(o.slot, "h-60 xl:h-[min(46svh,420px)]")}>
              <Flat art={{ title: title.trim() || "Your title", cover: coverImagePreview ? getImageUrl(coverImagePreview) : null, when, where: place(location) }} shape={shape} />
            </div>
            <p className="mt-6 line-clamp-2 text-2xl font-extrabold leading-tight tracking-[-0.035em] [overflow-wrap:anywhere]">{title.trim() || "Your title"}</p>
            <p className="mt-1 text-xl font-bold tabular-nums text-brand-100">{lowest === null ? "No price yet" : lowest > 0 ? `${isEvent && ticketTypes.length > 1 ? "From " : ""}${naira(lowest)}` : "Free"}</p>
            <div className="mt-6 hidden xl:block [&_button]:bg-white [&_button]:text-ink-dark [&_button:hover]:bg-brand-100">{save}</div>
          </aside>
          <div className="xl:hidden">{save}</div>
        </form>
      )}
    </DashboardPage>
  );
}

export default function CreateProductPage() {
  return (
    <Suspense fallback={<div className="min-h-svh bg-brand-600" />}>
      <ProductForm />
    </Suspense>
  );
}
