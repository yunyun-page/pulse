export interface InertableElement {
  inert?: boolean;
  parentElement: InertableElement | null;
}

export interface ModalBodyElement extends InertableElement {
  children: ArrayLike<InertableElement>;
}

export function isolateModalSiblings(
  modalElement: InertableElement | null,
  body: ModalBodyElement | null,
): () => void {
  if (!modalElement || !body) return () => {};

  let modalRoot: InertableElement | null = modalElement;
  while (modalRoot?.parentElement && modalRoot.parentElement !== body) {
    modalRoot = modalRoot.parentElement;
  }

  if (!modalRoot || modalRoot.parentElement !== body) {
    return () => {};
  }

  const inertSiblings: Array<{ element: InertableElement; inert: boolean }> = [];
  for (const sibling of Array.from(body.children)) {
    if (sibling === modalRoot) continue;
    inertSiblings.push({ element: sibling, inert: Boolean(sibling.inert) });
    sibling.inert = true;
  }

  return () => {
    for (const { element, inert } of inertSiblings) {
      element.inert = inert;
    }
  };
}

export function getFocusTrapTarget(
  activeIndex: number,
  focusableCount: number,
  shiftKey: boolean,
): number | null {
  if (focusableCount === 0) return null;
  if (shiftKey && activeIndex <= 0) return focusableCount - 1;
  if (!shiftKey && activeIndex === focusableCount - 1) return 0;
  return null;
}
