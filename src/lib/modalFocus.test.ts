import assert from "node:assert/strict";
import test from "node:test";
import {
  getFocusTrapTarget,
  isolateModalSiblings,
  type InertableElement,
  type ModalBodyElement,
} from "./modalFocus";

test("focus trap wraps from first/last and keeps interior tabs", () => {
  assert.equal(getFocusTrapTarget(0, 3, true), 2);
  assert.equal(getFocusTrapTarget(2, 3, false), 0);
  assert.equal(getFocusTrapTarget(1, 3, true), null);
  assert.equal(getFocusTrapTarget(0, 0, false), null);
});

test("isolateModalSiblings marks page wrapper inert while keeping portaled modal active and restores prior inert states", () => {
  const body: ModalBodyElement = {
    inert: false,
    parentElement: null,
    children: [],
  };

  const pageWrapper: InertableElement & { containsMain: boolean } = {
    inert: false,
    parentElement: body,
    containsMain: true,
  };
  const preInertSibling: InertableElement = {
    inert: true,
    parentElement: body,
  };
  const portalBackdrop: InertableElement = {
    inert: false,
    parentElement: body,
  };
  const modalDialog: InertableElement = {
    inert: false,
    parentElement: portalBackdrop,
  };

  body.children = [pageWrapper, preInertSibling, portalBackdrop];

  const restore = isolateModalSiblings(modalDialog, body);

  assert.equal(pageWrapper.inert, true);
  assert.equal(preInertSibling.inert, true);
  assert.equal(portalBackdrop.inert, false);
  assert.equal(modalDialog.inert, false);

  restore();

  assert.equal(pageWrapper.inert, false);
  assert.equal(preInertSibling.inert, true);
  assert.equal(portalBackdrop.inert, false);
});

test("isolateModalSiblings is a safe no-op for null or detached elements", () => {
  const body: ModalBodyElement = {
    inert: false,
    parentElement: null,
    children: [],
  };
  const pageWrapper: InertableElement = {
    inert: false,
    parentElement: body,
  };
  body.children = [pageWrapper];

  const detachedModal: InertableElement = {
    inert: false,
    parentElement: null,
  };

  const restoreNull = isolateModalSiblings(null, body);
  assert.equal(pageWrapper.inert, false);
  restoreNull();

  const restoreDetached = isolateModalSiblings(detachedModal, body);
  assert.equal(pageWrapper.inert, false);
  restoreDetached();
  assert.equal(pageWrapper.inert, false);
});
