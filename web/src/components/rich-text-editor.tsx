"use client";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { richText } from "@/components/kit";
import { Bold, Italic, List, ListOrdered, Heading2 } from "lucide-react";

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
}

export function RichTextEditor({ value, onChange, placeholder }: RichTextEditorProps) {
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [StarterKit],
    content: value,
    editorProps: {
      attributes: {
        class:
          `min-h-36 px-4 py-3 text-ink focus:outline-none ${richText}`,
      },
    },
    onUpdate: ({ editor }) => {
      onChange(editor.getHTML());
    },
  });

  if (!editor) return null;

  const toolbarBtn = (active: boolean, onClick: () => void, name: string, label: React.ReactNode) => (
    <button
      type="button"
      onMouseDown={e => { e.preventDefault(); onClick(); }}
      className={`grid size-10 place-items-center rounded-full transition-colors [&_svg]:size-5 ${
        active ? "bg-brand-500 text-white" : "text-ink hover:bg-brand-softer"
      }`}
      aria-label={name}
      aria-pressed={active}
    >
      {label}
    </button>
  );

  return (
    <div className="overflow-hidden rounded-2xl border-2 border-line-strong bg-surface focus-within:border-brand-500">
      {/* Toolbar */}
      <div className="flex items-center gap-1 border-b-2 border-line-strong p-1.5">
        {toolbarBtn(editor.isActive("bold"), () => editor.chain().focus().toggleBold().run(), "Bold", <Bold />)}
        {toolbarBtn(editor.isActive("italic"), () => editor.chain().focus().toggleItalic().run(), "Italic", <Italic />)}
        {toolbarBtn(editor.isActive("heading", { level: 2 }), () => editor.chain().focus().toggleHeading({ level: 2 }).run(), "Heading", <Heading2 />)}
        {toolbarBtn(editor.isActive("bulletList"), () => editor.chain().focus().toggleBulletList().run(), "Bullet list", <List />)}
        {toolbarBtn(editor.isActive("orderedList"), () => editor.chain().focus().toggleOrderedList().run(), "Numbered list", <ListOrdered />)}
      </div>
      {/* Editor area */}
      <div className="relative">
        {!editor.getText() && (
          <p className="pointer-events-none absolute px-4 py-3 text-[1.0625rem] leading-relaxed text-body select-none" aria-hidden>
            {placeholder}
          </p>
        )}
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
