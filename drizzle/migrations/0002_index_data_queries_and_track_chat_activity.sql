CREATE INDEX IF NOT EXISTS idx_documents_project_created ON public.documents (project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_document_chunks_user_document_chunk ON public.document_chunks (user_id, document_id, chunk_index);

CREATE OR REPLACE FUNCTION public.touch_conversation_from_message()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.conversation_id IS DISTINCT FROM OLD.conversation_id THEN
    UPDATE public.conversations SET updated_at = now() WHERE id = OLD.conversation_id;
  END IF;

  IF TG_OP = 'DELETE' THEN
    UPDATE public.conversations SET updated_at = now() WHERE id = OLD.conversation_id;
    RETURN OLD;
  END IF;

  UPDATE public.conversations SET updated_at = now() WHERE id = NEW.conversation_id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER touch_conversation_after_message_change
AFTER INSERT OR UPDATE OR DELETE ON public.messages
FOR EACH ROW EXECUTE FUNCTION public.touch_conversation_from_message();