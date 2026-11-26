ALTER TABLE public.documents DROP CONSTRAINT documents_conversation_id_fkey;
ALTER TABLE public.documents ADD CONSTRAINT documents_conversation_id_fkey
  FOREIGN KEY (conversation_id) REFERENCES public.conversations(id) ON DELETE SET NULL;