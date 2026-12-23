import type { Metadata } from "next";
import { SiteFooter } from "@/components/SiteFooter";

export const metadata: Metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  const h = "mt-6 font-display text-xl text-brand";
  return (
    <>
      <main id="main" className="mx-auto max-w-2xl px-4 pt-10">
        <h1 className="font-display text-3xl text-brand">Privacy Policy</h1>
        <p className="mt-2 text-muted">
          Last updated: December 22, 2026. Who we are: Chardikala Fitness &amp;
          Performance, operating the Chardikala Fitness app, based in Surrey, British
          Columbia, Canada. Contact: support@chardikalafitness.com.
        </p>

        <h2 className={h}>What we collect</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>
            Account details: first and last name, email, phone number, date of birth.
          </li>
          <li>
            Consultation bookings (chardikalafitness.com/consult): name, email, phone
            number, the time you pick and the goal you tell us. We use them to arrange and
            follow up on your consultation, send you the confirmation and reminders, and
            keep notes of our conversations with you. We only send you tips and offers by
            email if you tick that box, or for a limited time after you asked about our
            services, as Canadian law allows; every such email has an unsubscribe link. In
            those emails we note whether it arrived, was opened (a small invisible
            picture) and which link was tapped, and whether the same email address later
            created an app account, so we send fewer and more useful emails. The
            consultation time, your name, phone number and goal are also added to our
            coach&apos;s Google Calendar so she can call you.
          </li>
          <li>
            Health and fitness information you choose to give us: height, weight,
            measurements, goals, training preferences, injuries or limitations, pregnancy
            or postpartum status, check-in answers, water and steps.
          </li>
          <li>
            Apple Health, only if you connect it in the iPhone app: we read your daily
            step totals for the last 7 days and your latest body weight, and save them as
            your steps and weigh-ins, the same as if you typed them. We do not read any
            other Health data, we never write to Apple Health, and Health data is never
            used for advertising or shared with anyone outside the people listed below.
            You can stop it any time in the Health app or on Home.
          </li>
          <li>
            How you use the app: trainings started, lessons and videos watched, last time
            you opened the app, and which device you turn notifications on for.
          </li>
          <li>
            Membership status. Membership payments are handled by Stripe, outside the app.
            The app does not collect payment details, and we never see or store your card
            number.
          </li>
          <li>
            Progress photos and meal logs and photos, only if you choose to add them. They
            are stored privately and are never shown to other members; your CK coach and
            the CK team can see them to support you (see below).
          </li>
          <li>
            Community posts, photos, comments and reactions you choose to share with other
            members.
          </li>
          <li>Messages you send to our support team.</li>
          <li>
            WhatsApp messages, if you message our studio on WhatsApp or we write to you
            there: your phone number, WhatsApp name, the messages, photos, voice notes and
            files exchanged, and whether our messages were delivered or read. Because our
            number is also used in the WhatsApp Business app, this can include up to six
            months of earlier one-to-one chats and the contacts saved there. We use this
            to answer you and follow up on your enquiry. We do not use the content of your
            WhatsApp messages for advertising.
          </li>
          <li>
            If you join through a friend&apos;s invite link, we record who invited you.
          </li>
        </ul>

        <h2 className={h}>How we use it</h2>
        <p className="mt-2">
          To run the app, personalise your plan and reminders, keep you accountable,
          process your membership, answer your questions, show the community, and keep the
          service secure. We do not use your health information for advertising and we do
          not sell your personal information. We do not track you across other apps or
          websites.
        </p>

        <h2 className={h}>Who can see your health information</h2>
        <p className="mt-2">
          Your CK coach, the CK admins and the owners can see what you enter in the app,
          including your questionnaire answers, daily and weekly check-ins, weight,
          measurements, activity, notes, progress photos, and meal logs and photos, so
          they can coach and support you. This is part of how the coaching service works
          and you agree to it when you sign up. Support staff and content editors cannot
          see these records. Other members never see them. Every time staff open your
          record it is logged. Staff can also see your name, email, phone, membership and
          activity to run the service. Your health information is never sent to our email
          or CRM tools. Ask Coach chats, and the short notes Coach saves about you, are
          visible to you and to owners, admins and coaches; you can delete them in Ask
          Coach at any time.
        </p>

        <h2 className={h}>Who we share data with</h2>
        <p className="mt-2">
          Service providers that help us run the app, under contract: Supabase (database
          and sign-in), Vercel (hosting), Cloudflare (video and file storage), Stripe
          (membership payments, outside the app), Anthropic (AI estimates of meals you
          choose to scan, using only the photo and note you send, never your name or
          email; and, for CK Members who use Ask Coach, the questions you type plus the
          any photos you choose to share (not saved by us), and the profile, questionnaire
          and progress details needed to answer them, never your email or phone; Anthropic
          does not use them to train its models), Resend (account and news emails),
          Toasted Media CRM (follow-up messages you have agreed to), and, on our website
          only, Google Analytics and Meta (Facebook and Instagram) for measuring visits
          and our advertising (see Cookies below). If you write to us on WhatsApp, Meta
          (WhatsApp) delivers the messages, and Anthropic&apos;s AI helps our team look up
          your enquiry and draft replies and follow-ups, using details such as your name,
          contact details, goal and recent messages; a member of our team reviews every
          such draft before it is sent. Some of these may store data outside Canada,
          including in the United States. We may also share information if the law
          requires it.
        </p>

        <h2 className={h}>Your choices</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Download a copy of your data from Profile.</li>
          <li>Correct your details in Profile.</li>
          <li>
            Delete your account and data from Profile. This is permanent. We also cancel
            any membership first.
          </li>
          <li>
            Choose which reminders and messages you get, and turn marketing off at any
            time.
          </li>
          <li>
            To have your WhatsApp conversation with us deleted from our system, email
            support@chardikalafitness.com. These chats are kept separately from the app,
            so deleting your app account does not remove them.
          </li>
          <li>
            Ask us questions or raise a concern about how your information is used at
            support@chardikalafitness.com. Deleting your account removes your app records.
          </li>
        </ul>

        <h2 className={h}>How long we keep it</h2>
        <p className="mt-2">
          While your account is open. When you delete your account we remove your personal
          data from the app. Copies may remain in secure backups for a limited time, and
          payment records are kept for as long as the law requires.
        </p>
        <p className="mt-2">
          We keep WhatsApp chats in our system while you are a client. If you are not a
          client, or you stop being one, we delete them one year after the last message.
          You can ask us to delete them sooner.
        </p>

        <h2 className={h}>Cookies</h2>
        <p className="mt-2">
          We use cookies to keep you signed in. On our website (in a web browser, not in
          the iPhone or Android app) we also use Google Analytics and the Meta Pixel to
          understand which pages and buttons people use and to measure and improve our
          ads, including showing our ads to people who visited the site. They record
          things like the pages you open, the buttons you tap, and when you create an
          account or start a training, together with your browser and device details. We
          never send them your health information, measurements, photos, check-ins,
          messages or meal logs. We also send the same events to Meta directly from our
          server (Meta Conversions API) so our ad results are counted correctly; when we
          do, your email address is only sent as a one-way scrambled code (a hash), never
          as readable text. This applies to chardikalafitness.com and
          app.chardikalafitness.com in a web browser. Our iPhone and Android apps do not
          use these tools and do not track you across other companies&apos; apps or
          websites.
        </p>
        <p className="mt-2">
          You can block these cookies in your browser settings, use Google&apos;s opt-out
          add-on (tools.google.com/dlpage/gaoptout) and choose your ad preferences in your
          Facebook or Instagram settings. Signing in and using the app still works.
        </p>

        <h2 className={h}>Age</h2>
        <p className="mt-2">Chardikala Fitness is for adults aged 18 and over.</p>

        <h2 className={h}>Changes to this policy</h2>
        <p className="mt-2">
          If we make important changes we will tell you in the app or by email before they
          apply.
        </p>

        <h2 className={h}>Questions or complaints</h2>
        <p className="mt-2">
          Email our privacy contact at support@chardikalafitness.com and we will respond
          promptly. You may also contact the Office of the Privacy Commissioner of Canada.
        </p>
      </main>
      <SiteFooter />
    </>
  );
}
