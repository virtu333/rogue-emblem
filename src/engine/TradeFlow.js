export function shouldAllowUndoMove(preMoveLoc, tradeMutatedThisSession) {
  return Boolean(preMoveLoc) && !tradeMutatedThisSession;
}
