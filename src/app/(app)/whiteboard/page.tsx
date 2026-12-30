import { WhiteboardStudio } from "@/components/whiteboard/whiteboard-studio";

export default async function WhiteboardPage({
  searchParams,
}: {
  searchParams: Promise<{ set?: string; doc?: string }>;
}) {
  const { set, doc } = await searchParams;
  return <WhiteboardStudio initialSet={set} initialDoc={doc} />;
}
