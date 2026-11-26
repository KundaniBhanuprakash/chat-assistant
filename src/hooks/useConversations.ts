import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { removeChatImageObjects } from "@/lib/chatImages";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt?: string;
}

interface Conversation {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  project_id?: string | null;
}

// Only the most recent messages are loaded to keep long chats fast.
const MESSAGE_PAGE_SIZE = 100;

interface MessageCursor {
  createdAt: string;
  id: string;
}

interface MessagePage {
  messages: Message[];
  hasMore: boolean;
}

const toMessages = (
  rows: { id: string; role: string; content: string; created_at: string }[]
): Message[] =>
  rows
    .slice()
    .reverse()
    .map((msg) => ({
      id: msg.id,
      role: msg.role as Message["role"],
      content: msg.content,
      createdAt: msg.created_at,
    }));

export const useConversations = (userId: string | undefined, projectId: string | null = null) => {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [currentConversationId, setCurrentConversationId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Fetch all conversations
  const fetchConversations = useCallback(async () => {
    if (!userId) return;
    
    const { data, error } = await supabase
      .from("conversations")
      .select("*")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(100);

    if (error) {
      console.error("Error fetching conversations:", error);
      toast.error("Could not load your conversations.");
    } else {
      setConversations(data || []);
    }
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    fetchConversations();
  }, [fetchConversations]);

  // Create a new conversation
  const createConversation = useCallback(async (firstMessage: string): Promise<string | null> => {
    if (!userId) return null;

    const title = firstMessage.slice(0, 50) + (firstMessage.length > 50 ? "..." : "");
    
    const { data, error } = await supabase
      .from("conversations")
      .insert({ user_id: userId, title, project_id: projectId })
      .select()
      .single();

    if (error) {
      console.error("Error creating conversation:", error);
      toast.error("Failed to create conversation");
      return null;
    }

    setConversations((prev) => [data, ...prev]);
    setCurrentConversationId(data.id);
    return data.id;
  }, [userId, projectId]);

  // Load messages for a conversation
  const loadMessages = useCallback(async (conversationId: string): Promise<MessagePage | null> => {
    const { data, error } = await supabase
      .from("messages")
      .select("id, role, content, created_at")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(MESSAGE_PAGE_SIZE + 1);

    if (error) {
      console.error("Error loading messages:", error);
      toast.error("Could not load this conversation.");
      return null;
    }

    const rows = data ?? [];
    return {
      messages: toMessages(rows.slice(0, MESSAGE_PAGE_SIZE)),
      hasMore: rows.length > MESSAGE_PAGE_SIZE,
    };
  }, []);

  const loadOlderMessages = useCallback(
    async (conversationId: string, before: MessageCursor): Promise<MessagePage | null> => {
      const { data, error } = await supabase
        .from("messages")
        .select("id, role, content, created_at")
        .eq("conversation_id", conversationId)
        .or(`created_at.lt.${before.createdAt},and(created_at.eq.${before.createdAt},id.lt.${before.id})`)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(MESSAGE_PAGE_SIZE + 1);

      if (error) {
        console.error("Error loading earlier messages:", error);
        toast.error("Could not load earlier messages.");
        return null;
      }

      const rows = data ?? [];
      return {
        messages: toMessages(rows.slice(0, MESSAGE_PAGE_SIZE)),
        hasMore: rows.length > MESSAGE_PAGE_SIZE,
      };
    },
    []
  );

  /**
   * Copy an earlier slice of a conversation into a brand-new conversation so an
   * edited message starts a fresh branch without touching the original history.
   */
  const createBranch = useCallback(
    async (history: Message[], title: string): Promise<string | null> => {
      if (!userId) return null;

      const { data, error } = await supabase
        .from("conversations")
        .insert({
          user_id: userId,
          title: title.slice(0, 50) + (title.length > 50 ? "..." : ""),
          project_id: projectId,
        })
        .select()
        .single();

      if (error || !data) {
        console.error("Error branching conversation:", error);
        toast.error("Could not start a new branch");
        return null;
      }

      if (history.length > 0) {
        const { error: copyError } = await supabase.from("messages").insert(
          history.map((m) => ({
            conversation_id: data.id,
            role: m.role,
            content: m.content,
          }))
        );
        if (copyError) {
          console.error("Error copying branch history:", copyError);
          toast.error("Could not copy the earlier messages");
          return null;
        }
      }

      setConversations((prev) => [data, ...prev]);
      setCurrentConversationId(data.id);
      return data.id;
    },
    [userId, projectId]
  );

  // Save a message
  const saveMessage = useCallback(async (
    conversationId: string,
    role: "user" | "assistant",
    content: string
  ): Promise<string | null> => {
    const { data, error } = await supabase
      .from("messages")
      .insert({ conversation_id: conversationId, role, content })
      .select()
      .single();

    if (error) {
      console.error("Error saving message:", error);
      toast.error("Message could not be saved to your history.");
      return null;
    }

    // Update conversation's updated_at
    await supabase
      .from("conversations")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", conversationId);

    return data.id;
  }, []);

  // Delete a single message
  const deleteMessage = useCallback(async (messageId: string): Promise<boolean> => {
    const { data: message, error: readError } = await supabase
      .from("messages")
      .select("content")
      .eq("id", messageId)
      .maybeSingle();
    if (readError) {
      console.error("Error preparing message deletion:", readError);
      toast.error("Could not prepare this message for deletion.");
      return false;
    }

    const { error } = await supabase.from("messages").delete().eq("id", messageId);
    if (error) {
      console.error("Error deleting message:", error);
      toast.error("Failed to delete message");
      return false;
    }

    if (userId && message?.content && !(await removeChatImageObjects([message.content], userId))) {
      toast.error("Message deleted, but its image could not be removed from private storage.");
    }
    return true;
  }, [userId]);

  // Delete a conversation

  const deleteConversation = useCallback(async (conversationId: string) => {
    const { data: imageMessages, error: readError } = await supabase
      .from("messages")
      .select("content")
      .eq("conversation_id", conversationId)
      .ilike("content", "%[[image:%");
    if (readError) {
      console.error("Error preparing conversation deletion:", readError);
      toast.error("Could not prepare this conversation for deletion.");
      return;
    }

    const { error } = await supabase
      .from("conversations")
      .delete()
      .eq("id", conversationId);

    if (error) {
      console.error("Error deleting conversation:", error);
      toast.error("Failed to delete conversation");
      return;
    }

    const imagesRemoved = userId
      ? await removeChatImageObjects((imageMessages ?? []).map((message) => message.content), userId)
      : true;
    if (imagesRemoved) {
      toast.success("Conversation deleted. Its attached documents were kept.");
    } else {
      toast.error("Conversation deleted, but some images could not be removed from private storage.");
    }
    setConversations((prev) => prev.filter((c) => c.id !== conversationId));
    if (currentConversationId === conversationId) {
      setCurrentConversationId(null);
    }
  }, [currentConversationId, userId]);

  const selectConversation = useCallback((id: string | null) => {
    setCurrentConversationId(id);
  }, []);

  const startNewChat = useCallback(() => {
    setCurrentConversationId(null);
  }, []);

  return {
    conversations,
    currentConversationId,
    loading,
    createConversation,
    createBranch,
    loadMessages,
    loadOlderMessages,
    saveMessage,
    deleteConversation,
    deleteMessage,
    selectConversation,
    startNewChat,
    refreshConversations: fetchConversations,
  };
};
