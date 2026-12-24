import { Metadata } from "next";
import { PageHead, legalText } from "@/components/kit";

export const metadata: Metadata = {
  title: "Terms of Service — Darra",
  description:
    "The terms that govern buying and selling digital products and event tickets on Darra.",
};

export default function TermsPage() {
  return (
    <>
      <PageHead title="Terms" lead="Last updated 30 July 2026" tone="navy" />
      <article className={legalText}>
        <p>
          These Terms of Service (&quot;Terms&quot;) govern your use of Darra
          (darra.com.ng), a marketplace for digital products and event tickets.
          By creating an account or using Darra, you agree to these Terms.
        </p>

        <h2>1. Eligibility and accounts</h2>
        <p>
          You must be at least 18 years old to use Darra. You are responsible for
          the activity on your account and for keeping your password secure.
          Please provide accurate information and keep it up to date.
        </p>

        <h2>2. How Darra works</h2>
        <p>
          Buyers browse and purchase digital products and event tickets. Sellers
          list and sell their own digital products and events. Darra provides the
          platform that connects the two.
        </p>

        <h2>3. Seller terms</h2>
        <ul>
          <li>You may only list products you own or have the right to sell.</li>
          <li>Prohibited content includes anything illegal, infringing, harmful, or misleading.</li>
          <li>Darra charges a <strong>4% platform fee</strong> on each sale; you keep 96%.</li>
          <li>Payouts are made to a verified Nigerian bank account, with a minimum of NGN 1,000, normally within 12–14 hours of a valid request.</li>
          <li>You are responsible for your listings, delivering what you describe, and any taxes on your earnings.</li>
        </ul>

        <h2>4. Buyer terms</h2>
        <ul>
          <li>Digital products are delivered immediately after payment — as a download or a QR-coded ticket.</li>
          <li>Because products are digital and delivered instantly, sales are generally final. If something is wrong with your purchase, contact <a href="mailto:support@darra.com.ng">support@darra.com.ng</a> and we will review it.</li>
          <li>Each event ticket QR code is valid for a single entry and is verified at the event.</li>
        </ul>

        <h2>5. Payments</h2>
        <p>
          Payments are processed by Flutterwave and Paystack. All prices are in
          Nigerian Naira (NGN). Darra does not store your card details.
        </p>

        <h2>6. Intellectual property</h2>
        <p>
          Sellers retain ownership of the content they upload and grant Darra a
          licence to host and display it in order to operate the marketplace.
          Products you purchase are for your own use — you may not copy, resell,
          or redistribute them.
        </p>

        <h2>7. Prohibited conduct</h2>
        <ul>
          <li>No fraud, illegal activity, or infringement of others&apos; rights.</li>
          <li>No attempts to disrupt, overload, or gain unauthorised access to the platform.</li>
          <li>No reselling of other people&apos;s products without the right to do so.</li>
        </ul>

        <h2>8. Disclaimers and liability</h2>
        <p>
          Darra is a marketplace that connects buyers and sellers; we do not
          create the products that sellers list. The service is provided
          &quot;as is&quot;. To the fullest extent permitted by law, Darra is not
          liable for indirect or consequential damages, and our total liability
          for any claim is limited to the amount of the relevant transaction.
        </p>

        <h2>9. Termination</h2>
        <p>
          We may suspend or terminate accounts that violate these Terms or that
          put the platform or its users at risk.
        </p>

        <h2>10. Governing law</h2>
        <p>
          These Terms are governed by the laws of the Federal Republic of
          Nigeria.
        </p>

        <h2>11. Changes to these Terms</h2>
        <p>
          We may update these Terms from time to time. Continued use of Darra
          after changes take effect means you accept the updated Terms.
        </p>

        <h2>12. Contact us</h2>
        <p>
          Questions about these Terms? Email{" "}
          <a href="mailto:support@darra.com.ng">support@darra.com.ng</a>.
        </p>
      </article>
    </>
  );
}
