import { TutorRoom } from "@/components/tutor/tutor-room";

export default async function TutorPage({
  searchParams,
}: {
  searchParams: Promise<{ set?: string }>;
}) {
  const { set } = await searchParams;
  return <TutorRoom initialSet={set} />;
}
