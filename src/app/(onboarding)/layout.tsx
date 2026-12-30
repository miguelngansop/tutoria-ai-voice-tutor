import type { Metadata } from "next";

// Full-screen onboarding group — deliberately without the (app) sidebar/nav
// so the flow can breathe.
export const metadata: Metadata = {
  title: "Get started",
};

export default function OnboardingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
