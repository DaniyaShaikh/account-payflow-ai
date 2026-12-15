import { createFileRoute } from "@tanstack/react-router";
import { ReplyWorkspace } from "@/components/reply-workspace";

export const Route = createFileRoute("/communications/replies/$conversationId")({
  head: () => ({
    meta: [
      { title: "Customer Conversation — PayFlow" },
      { name: "description", content: "Shared customer conversation with the full trail, reply composer, account details and workflow controls." },
      { property: "og:title", content: "Customer Conversation — PayFlow" },
      { property: "og:description", content: "Review a customer reply, draft a response and send it from the shared inbox." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ConversationPage,
});

function ConversationPage() {
  const { conversationId } = Route.useParams();
  return <ReplyWorkspace conversationId={conversationId} />;
}
