"use client";

import Link from "next/link";
import {
  CalendarCheck2,
  CheckCircle2,
  Clock3,
  CreditCard,
  ShieldCheck,
  Sparkles,
  WashingMachine,
} from "lucide-react";
import AppNav from "@/components/AppNav";
import { MachineVisual } from "@/components/ui";
import { useSession } from "@/components/providers";

export default function HomePage() {
  const { signedIn, loading } = useSession();

  return (
    <>
      <AppNav />
      <main id="main-content">
        <section className="hero">
          <div className="hero-copy">
            <span className="hero-tag">
              <Sparkles size={14} />
              Your laundry, a little simpler
            </span>

            <h1>
              Fresh clothes.
              <br />
              More <span>free time.</span>
            </h1>

            <p>
              Skip the guesswork on laundry day. Find a washer or dryer, save
              your spot, and get back to the things you love.
            </p>

            <div className="hero-actions">
              <Link href="/machines" className="btn btn-primary">
                <WashingMachine size={18} />
                Find your machine
              </Link>

              {/* Display the appropriate button based on authentication */}
              {!loading && (
                <Link
                  href={signedIn ? "/reservations" : "/signup"}
                  className="btn btn-secondary"
                >
                  {signedIn ? "My reservations" : "Create an account"}
                </Link>
              )}
            </div>

            <div className="hero-note">
              <CheckCircle2 size={17} />
              Browse availability before you book.
            </div>
          </div>

          <div
            className="hero-art"
            role="img"
            aria-label="Illustration of a washer and dryer"
          >
            <MachineVisual />
            <MachineVisual type="DRYER" />

            <div className="art-label">
              <CalendarCheck2 size={23} />
              <span>
                Save your spot<small>Plan laundry around your day</small>
              </span>
            </div>

            <div className="art-label art-bottom">
              <Clock3 size={22} />
              <span>
                On your schedule<small>Choose a time that suits you</small>
              </span>
            </div>
          </div>
        </section>

        <section className="landing-section">
          <p className="eyebrow">Less waiting. More living.</p>

          <h2>Laundry day, made easy.</h2>

          <p className="muted">
            Everything you need to plan your next wash, all in one place.
          </p>

          <div className="feature-grid">
            {[
              {
                icon: WashingMachine,
                title: "Find the right fit",
                text: "Browse washers and dryers by type and capacity. Check the booked times before choosing your machine.",
              },
              {
                icon: CalendarCheck2,
                title: "Make time for your day",
                text: "Pick your date and time, reserve your machine, and keep all your reservations together.",
              },
              {
                icon: CreditCard,
                title: "A simple checkout",
                text: "Confirm your reservation with a simulated payment. Choose a test payment outcome without entering card details.",
              },
            ].map(({ icon: Icon, title, text }) => (
              <article className="card feature-card" key={title}>
                <span className="feature-icon">
                  <Icon size={24} aria-hidden="true" />
                </span>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="landing-section">
          <div className="landing-cta">
            <div>
              <p className="eyebrow" style={{ color: "#7dd3fc" }}>
                <ShieldCheck size={15} />A smarter laundry routine
              </p>
              <h2>A fresh start for your laundry day.</h2>
              <p>Your next wash is just a few clicks away.</p>
            </div>

            <Link href="/machines" className="btn btn-primary">
              Explore machines
            </Link>
          </div>
        </section>
      </main>

      <footer className="app-footer">
        <span>Smart Laundromat</span>
        <span>Make room for the rest of your day.</span>
      </footer>
    </>
  );
}
