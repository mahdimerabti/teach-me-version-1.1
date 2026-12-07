-- ==============================================================================
-- Migration: Whiteboard Sticky Notes Kind Support
-- Expands whiteboard_objects_kind_check to natively allow 'sticky' objects.
-- Safe & Idempotent for Supabase SQL Editor.
-- ==============================================================================

alter table public.whiteboard_objects
  drop constraint if exists whiteboard_objects_kind_check;

alter table public.whiteboard_objects
  add constraint whiteboard_objects_kind_check
  check (kind in ('image', 'text', 'sticky'));
