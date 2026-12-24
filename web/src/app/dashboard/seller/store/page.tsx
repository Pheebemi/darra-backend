"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Copy, ExternalLink, ImagePlus } from "lucide-react";
import { toast } from "sonner";
import { DashboardPage, Loading } from "@/components/dashboard/dashboard-layout";
import { Busy, Panel, btn } from "@/components/kit";
import { RichTextEditor } from "@/components/rich-text-editor";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/auth/auth-context";
import { cn, getImageUrl } from "@/lib/utils";

interface StoreProfile {
  brand_name: string;
  brand_slug: string;
  about: string;
  open_time: string;
  close_time: string;
  store_active: boolean;
  banner_url: string | null;
}

const MAX_BANNER_KB = 100;

export default function SellerStorePage() {
  const { isAuthenticated } = useAuth();
  const bannerInputRef = useRef<HTMLInputElement>(null);

  const [profile, setProfile] = useState<StoreProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);

  const [about, setAbout] = useState("");
  const [openTime, setOpenTime] = useState("09:00");
  const [closeTime, setCloseTime] = useState("18:00");
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [bannerPreview, setBannerPreview] = useState<string | null>(null);

  useEffect(() => {
    if (isAuthenticated) fetchStore();
  }, [isAuthenticated]);

  const fetchStore = async () => {
    try {
      const res = await fetch("/api/seller/store");
      if (!res.ok) throw new Error("Failed");
      const data = await res.json();
      setProfile(data);
      setAbout(data.about || "");
      setOpenTime(data.open_time || "09:00");
      setCloseTime(data.close_time || "18:00");
    } catch {
      toast.error("Failed to load store details");
    } finally {
      setLoading(false);
    }
  };

  const handleBannerChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_BANNER_KB * 1024) {
      toast.error(`Banner must be ${MAX_BANNER_KB} KB or smaller.`);
      e.target.value = "";
      return;
    }
    setBannerFile(file);
    setBannerPreview(URL.createObjectURL(file));
  };

  const clearBanner = () => {
    setBannerFile(null);
    if (bannerPreview) URL.revokeObjectURL(bannerPreview);
    setBannerPreview(null);
    if (bannerInputRef.current) bannerInputRef.current.value = "";
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      let res: Response;
      if (bannerFile) {
        const form = new FormData();
        form.append("about", about);
        form.append("open_time", openTime);
        form.append("close_time", closeTime);
        form.append("banner", bannerFile);
        res = await fetch("/api/seller/store", { method: "PATCH", body: form });
      } else {
        res = await fetch("/api/seller/store", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ about, open_time: openTime, close_time: closeTime }),
        });
      }
      if (!res.ok) throw new Error("Failed");
      const data = await res.json();
      setProfile(data);
      clearBanner();
      toast.success("Store details updated.");
    } catch {
      toast.error("Failed to save changes.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async () => {
    if (!profile) return;
    setToggling(true);
    try {
      const res = await fetch("/api/seller/store", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ store_active: !profile.store_active }),
      });
      if (!res.ok) throw new Error("Failed");
      const data = await res.json();
      setProfile(data);
      toast.success(data.store_active ? "Store is now open." : "Store is now closed.");
    } catch {
      toast.error("Failed to update store status.");
    } finally {
      setToggling(false);
    }
  };

  const banner = bannerPreview || (profile?.banner_url ? getImageUrl(profile.banner_url) : null);
  const open = !!profile?.store_active;
  const link = profile?.brand_slug ? `/store/${profile.brand_slug}` : null;

  return (
    <DashboardPage
      role="seller" title="My store" lead={profile?.brand_name}
      actions={link && <Link href={link} target="_blank" className={btn({ tone: "soft", size: "lg" })}>Visit it <ExternalLink /></Link>}
    >
      {loading ? <Loading rows={4} /> : (
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <Panel className="space-y-8">
            <div>
              <p className="text-xl font-extrabold tracking-tight text-ink">Banner</p>
              <div className="relative mt-4 grid aspect-[4/1.4] w-full place-items-center overflow-hidden rounded-[20px] bg-brand-950 sm:aspect-[4/1]">
                {banner ? <img src={banner} alt="Your store's banner" className="h-full w-full object-cover" /> : <p className="text-lg font-bold text-brand-200">No banner yet</p>}
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button type="button" onClick={() => bannerInputRef.current?.click()} className={btn({ tone: "soft", size: "sm" })}><ImagePlus /> {banner ? "Change picture" : "Add a picture"}</button>
                {bannerFile && <button type="button" onClick={clearBanner} className={btn({ tone: "quiet", size: "sm" })}>Undo</button>}
                <p className="text-body">1200 × 300, up to {MAX_BANNER_KB} KB.</p>
              </div>
              <input ref={bannerInputRef} type="file" accept="image/*" className="hidden" onChange={handleBannerChange} />
            </div>

            <div>
              <Label className="mb-3 text-xl font-extrabold tracking-tight">About your store</Label>
              <RichTextEditor value={about} onChange={setAbout} placeholder="Say what you make and who it is for." />
            </div>

            <div>
              <p className="mb-3 text-xl font-extrabold tracking-tight text-ink">Hours</p>
              <div className="grid grid-cols-2 gap-4">
                <div><Label htmlFor="open_time" className="mb-2">Opens</Label><Input id="open_time" type="time" value={openTime} onChange={(e) => setOpenTime(e.target.value)} /></div>
                <div><Label htmlFor="close_time" className="mb-2">Closes</Label><Input id="close_time" type="time" value={closeTime} onChange={(e) => setCloseTime(e.target.value)} /></div>
              </div>
            </div>

            <button type="button" onClick={handleSave} disabled={saving} className={btn({ size: "lg" })}><Busy on={saving} label="Saving">Save changes</Busy></button>
          </Panel>

          <div className="space-y-5">
            <section className={cn("rounded-[28px] p-6 sm:p-8", open ? "bg-brand-950 text-white" : "bg-warn-soft text-ink")}>
              <p className="text-4xl font-extrabold tracking-[-0.045em]">{open ? "You're open." : "You're closed."}</p>
              <p className={cn("mt-2 text-lg", open ? "text-brand-200" : "text-body")}>{open ? "People can find your store and buy from it." : "Your store is hidden from buyers."}</p>
              <button type="button" onClick={handleToggle} disabled={toggling || !profile} className={cn(btn({ tone: open ? "line" : "blue" }), "mt-6")}>
                <Busy on={toggling} label="Changing">{open ? "Close my store" : "Open my store"}</Busy>
              </button>
            </section>

            {link && (
              <Panel>
                <p className="text-xl font-extrabold tracking-tight text-ink">Your link</p>
                <p className="mt-2 text-lg text-body [overflow-wrap:anywhere]">darra.com.ng{link}</p>
                <button
                  type="button" className={cn(btn(), "mt-5")}
                  onClick={async () => {
                    try { await navigator.clipboard.writeText(`${window.location.origin}${link}`); toast.success("Link copied"); }
                    catch { toast.error("Couldn't copy. Press and hold the link instead."); }
                  }}
                >
                  <Copy /> Copy link
                </button>
              </Panel>
            )}
          </div>
        </div>
      )}
    </DashboardPage>
  );
}
