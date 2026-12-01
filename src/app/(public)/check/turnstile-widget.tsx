"use client";

import { useEffect, useRef, useState } from "react";

type Api = { render: (el: HTMLElement, o: Record<string, unknown>) => string | undefined; remove: (id: string) => void };
declare global {
  interface Window {
    turnstile?: Api;
  }
}

let loading: Promise<Api> | null = null;
function load(): Promise<Api> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise<Api>((resolve, reject) => {
    const s = document.createElement("script");
    const fail = () => {
      loading = null;
      s.remove();
      reject(new Error("turnstile"));
    };
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : fail());
    s.onerror = fail;
    document.head.appendChild(s);
  });
  return loading;
}

/** Adds the hidden "cf-turnstile-response" field to the surrounding form. Remount it for each attempt: answers are single use. */
export function TurnstileWidget({ siteKey, onReady }: { siteKey: string; onReady: (ready: boolean) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let id: string | undefined;
    let gone = false;
    const problem = () => {
      if (gone) return;
      setFailed(true);
      onReady(false);
    };
    onReady(false);
    load().then((api) => {
      if (gone || !box.current) return;
      id = api.render(box.current, {
        sitekey: siteKey,
        action: "membership-check",
        theme: "light",
        size: box.current.clientWidth < 300 ? "compact" : "flexible",
        callback: () => {
          setFailed(false);
          onReady(true);
        },
        "expired-callback": () => onReady(false),
        "timeout-callback": () => onReady(false),
        "error-callback": () => {
          problem();
          return true;
        },
      });
    }, problem);
    return () => {
      gone = true;
      if (id) window.turnstile?.remove(id);
    };
  }, [siteKey, onReady]);

  return (
    <div>
      <div ref={box} className="min-h-[65px]" />
      {failed && (
        <p role="alert" className="mt-2 text-sm text-signal">
          The security check could not load. Check your connection, then{" "}
          <button type="button" className="font-semibold underline" onClick={() => window.location.assign("/check")}>
            reload the page
          </button>
          .
        </p>
      )}
      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
        Cloudflare Turnstile checks that you are not a robot, using technical details such as your IP address and browser. We do not send Cloudflare your name or phone number.{" "}
        <a className="underline" href="https://www.cloudflare.com/turnstile-privacy-policy/" target="_blank" rel="noopener noreferrer">
          Turnstile privacy notice
        </a>
      </p>
    </div>
  );
}
