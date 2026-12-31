import type { InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";

function describedBy(id: string | undefined, hint?: string, error?: string) {
  const ids = [hint ? `${id}-hint` : "", error ? `${id}-error` : ""].filter(Boolean);
  return ids.length ? ids.join(" ") : undefined;
}

type BaseProps = {
  label?: string;
  hint?: string;
  error?: string;
  wrapperClassName?: string;
};

export function Input({
  label,
  hint,
  error,
  id,
  className = "",
  wrapperClassName = "",
  ...props
}: BaseProps & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={`cp-field ${wrapperClassName}`}>
      {label && <span className="cp-label">{label}</span>}
      <input
        id={id}
        className={`cp-input ${className}`}
        aria-invalid={error ? "true" : undefined}
        aria-describedby={describedBy(id, hint, error)}
        {...props}
      />
      {hint && !error && <span id={id ? `${id}-hint` : undefined} className="cp-help">{hint}</span>}
      {error && <span id={id ? `${id}-error` : undefined} className="cp-error" role="alert">{error}</span>}
    </label>
  );
}

export function Textarea({
  label,
  hint,
  error,
  id,
  className = "",
  wrapperClassName = "",
  ...props
}: BaseProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <label className={`cp-field ${wrapperClassName}`}>
      {label && <span className="cp-label">{label}</span>}
      <textarea
        id={id}
        className={`cp-input ${className}`}
        aria-invalid={error ? "true" : undefined}
        aria-describedby={describedBy(id, hint, error)}
        {...props}
      />
      {hint && !error && <span id={id ? `${id}-hint` : undefined} className="cp-help">{hint}</span>}
      {error && <span id={id ? `${id}-error` : undefined} className="cp-error" role="alert">{error}</span>}
    </label>
  );
}

export function Select({
  label,
  hint,
  error,
  id,
  className = "",
  wrapperClassName = "",
  children,
  ...props
}: BaseProps & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <label className={`cp-field ${wrapperClassName}`}>
      {label && <span className="cp-label">{label}</span>}
      <select
        id={id}
        className={`cp-input ${className}`}
        aria-invalid={error ? "true" : undefined}
        aria-describedby={describedBy(id, hint, error)}
        {...props}
      >
        {children}
      </select>
      {hint && !error && <span id={id ? `${id}-hint` : undefined} className="cp-help">{hint}</span>}
      {error && <span id={id ? `${id}-error` : undefined} className="cp-error" role="alert">{error}</span>}
    </label>
  );
}
