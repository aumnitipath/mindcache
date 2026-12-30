import { useLayoutEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { showTelegramBackButton } from "../services/telegram";

function revealField(target: Element | null) {
	if (
		!(target instanceof HTMLElement) ||
		!target.matches("input, select, textarea")
	)
		return;
	const body = target.closest(".sheet-body");
	if (!body) return;
	const field = target.getBoundingClientRect();
	const bounds = body.getBoundingClientRect();
	if (field.top < bounds.top || field.bottom > bounds.bottom) {
		target.scrollIntoView({ block: "nearest", inline: "nearest" });
	}
}

export function Sheet({
	title,
	onClose,
	children,
	busy = false,
}: {
	title: string;
	onClose: () => void;
	children: ReactNode;
	busy?: boolean;
}) {
	const dialog = useRef<HTMLDialogElement>(null);
	const busyRef = useRef(busy);
	useLayoutEffect(() => {
		busyRef.current = busy;
	}, [busy]);
	useLayoutEffect(() => {
		const element = dialog.current;
		if (!element) return;
		element.showModal();
		const back = showTelegramBackButton(() => {
			if (!busyRef.current) element.close();
		});
		const viewport = window.visualViewport;
		const position = () => {
			if (!viewport) return;
			const bottom = Math.max(
				0,
				window.innerHeight - viewport.height - viewport.offsetTop,
			);
			element.style.setProperty("--keyboard-inset", bottom + "px");
			element.style.setProperty("--visible-height", viewport.height + "px");
		};
		const resize = () => {
			position();
			if (element.contains(document.activeElement))
				revealField(document.activeElement);
		};
		position();
		viewport?.addEventListener("resize", resize);
		viewport?.addEventListener("scroll", position);
		return () => {
			back?.();
			viewport?.removeEventListener("resize", resize);
			viewport?.removeEventListener("scroll", position);
			element.close();
		};
	}, []);
	return (
		<dialog
			className="sheet"
			ref={dialog}
			aria-labelledby="sheet-title"
			onClose={onClose}
			onFocus={(event) => revealField(event.target)}
			onCancel={(event) => {
				if (busy) event.preventDefault();
			}}
		>
			<div className="sheet-header">
				<h2 id="sheet-title">{title}</h2>
				<button
					type="button"
					className="icon"
					aria-label="ปิด"
					disabled={busy}
					onClick={() => dialog.current?.close()}
				>
					<X aria-hidden="true" />
				</button>
			</div>
			{children}
		</dialog>
	);
}
