"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, Trash2 } from "lucide-react";
import { Busy, H2, Panel, btn } from "@/components/kit";
import { Textarea } from "@/components/ui/textarea";
import { StarRating, StarPicker } from "@/components/star-rating";
import { useAuth } from "@/lib/auth/auth-context";
import { errorMessage } from "@/lib/api/errors";

interface Review {
  id: number;
  rating: number;
  comment: string;
  created_at: string;
  user_name: string;
  is_own: boolean;
}

interface ReviewsPayload {
  results: Review[];
  average_rating: number | null;
  review_count: number;
  can_review: boolean;
  has_reviewed: boolean;
}

const fmtDate = (s: string) =>
  new Date(s).toLocaleDateString("en-NG", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

export function ProductReviews({ productId }: { productId: number | string }) {
  const { isAuthenticated } = useAuth();
  const [data, setData] = useState<ReviewsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/products/${productId}/reviews`);
      if (!res.ok) throw new Error("Failed to load reviews");
      const payload: ReviewsPayload = await res.json();
      setData(payload);

      // Pre-fill the form with the buyer's existing review so a second
      // submission reads as editing rather than starting over.
      const own = payload.results.find((r) => r.is_own);
      if (own) {
        setRating(own.rating);
        setComment(own.comment);
      }
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [productId]);

  useEffect(() => {
    load();
  }, [load]);

  const submit = async () => {
    if (rating < 1) {
      toast.error("Pick a star rating first");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/products/${productId}/reviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating, comment: comment.trim() }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "Failed to save your review");
      toast.success(data?.has_reviewed ? "Review updated" : "Thanks for your review!");
      await load();
    } catch (err) {
      toast.error(errorMessage(err, "Failed to save your review"));
    } finally {
      setSubmitting(false);
    }
  };

  const remove = async () => {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/products/${productId}/reviews`, { method: "DELETE" });
      if (!res.ok && res.status !== 204) throw new Error("Failed to delete your review");
      toast.success("Review removed");
      setRating(0);
      setComment("");
      await load();
    } catch (err) {
      toast.error(errorMessage(err, "Failed to delete your review"));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-10">
        <Loader2 className="h-5 w-5 animate-spin text-accent-link" />
      </div>
    );
  }

  if (!data) return null;

  return (
    <section className="grid grid-cols-1 gap-x-[6vw] gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <div>
        <H2>Reviews</H2>
        {data.review_count > 0 && data.average_rating !== null && (
          <div className="mt-5 flex items-end gap-4">
            <p className="text-7xl font-extrabold leading-none tracking-[-0.05em] tabular-nums text-ink">{data.average_rating.toFixed(1)}</p>
            <div className="pb-1">
              <StarRating value={data.average_rating} size="lg" />
              <p className="mt-1 text-body">{data.review_count} {data.review_count === 1 ? "review" : "reviews"}</p>
            </div>
          </div>
        )}
        {!data.can_review && !isAuthenticated && (
          <p className="mt-5 max-w-sm text-lg text-body">Only people who bought this can review it.</p>
        )}
      </div>

      <div>
        {/* Write / edit — only for people who actually bought it. */}
        {data.can_review && (
          <Panel className="mb-8">
            <p className="mb-4 text-xl font-extrabold tracking-tight text-ink">{data.has_reviewed ? "Your review" : "How was it?"}</p>
            <StarPicker value={rating} onChange={setRating} disabled={submitting} />
            <Textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Say what you thought (optional)"
              aria-label="Your review"
              rows={3}
              maxLength={2000}
              className="mt-5"
            />
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button type="button" onClick={submit} disabled={submitting} className={btn()}>
                <Busy on={submitting} label="Saving">{data.has_reviewed ? "Update review" : "Post review"}</Busy>
              </button>
              {data.has_reviewed && (
                <button type="button" onClick={remove} disabled={submitting} className={btn({ tone: "danger" })}>
                  <Trash2 /> Delete
                </button>
              )}
            </div>
          </Panel>
        )}

        {data.results.length === 0 ? (
          <p className="text-lg text-body">No reviews yet.</p>
        ) : (
          <ul className="border-t-2 border-line-strong">
            {data.results.map((review) => (
              <li key={review.id} className="border-b-2 border-line-strong py-6">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="text-lg font-bold text-ink">{review.user_name}{review.is_own && " (you)"}</span>
                  <StarRating value={review.rating} />
                  <span className="text-body">{fmtDate(review.created_at)}</span>
                </div>
                {review.comment && <p className="mt-2 max-w-[65ch] text-lg leading-relaxed text-body [overflow-wrap:anywhere]">{review.comment}</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
