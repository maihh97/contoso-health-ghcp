const defaultMemberRef = "CH-100004";

const elements = {
  memberPicker: document.querySelector("#member-picker"),
  loadError: document.querySelector("#load-error"),
  planDetails: document.querySelector("#plan-details"),
  claimsBody: document.querySelector("#claims-body"),
  claimsEmpty: document.querySelector("#claims-empty"),
  details: document.querySelector("#claim-details"),
  detailsHeading: document.querySelector("#details-heading"),
  detailsFacts: document.querySelector("#details-facts"),
  detailsTimeline: document.querySelector("#details-timeline"),
  closeDetails: document.querySelector("#close-details"),
  downloadSummary: document.querySelector("#download-summary"),
  downloadError: document.querySelector("#download-error"),
  form: document.querySelector("#claim-form"),
  formErrors: document.querySelector("#form-errors"),
  formSuccess: document.querySelector("#form-success"),
  treatment: document.querySelector("#treatment"),
  clinic: document.querySelector("#clinic"),
  amount: document.querySelector("#amount"),
  notes: document.querySelector("#notes"),
};

const pounds = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
const shortDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Europe/London",
});

const state = {
  plans: [],
  providers: [],
  members: [],
  memberRef: defaultMemberRef,
  openClaimRef: null,
  lastOpener: null,
};

function formatPence(pence) {
  return pounds.format(pence / 100);
}

function formatDate(isoDateTime) {
  return shortDate.format(new Date(isoDateTime));
}

function statusClass(status) {
  return `status status--${status.replace(/[A-Z]/g, (letter, index) => (index === 0 ? "" : "-") + letter.toLowerCase())}`;
}

function createElement(tag, options = {}, children = []) {
  const element = document.createElement(tag);
  if (options.className) element.className = options.className;
  if (options.text !== undefined) element.textContent = options.text;
  for (const [name, value] of Object.entries(options.attributes ?? {})) {
    element.setAttribute(name, value);
  }
  element.append(...children);
  return element;
}

function statusPill(status, label) {
  return createElement("span", { className: statusClass(status), text: label });
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { Accept: "application/json", ...(options.body ? { "Content-Type": "application/json" } : {}) },
  });
  const body = await response.json().catch(() => ({}));
  return { status: response.status, ok: response.ok, body };
}

async function getJson(url) {
  const result = await requestJson(url);
  if (!result.ok) {
    throw new Error(`Request to ${url} failed with status ${result.status}`);
  }
  return result.body;
}

function showLoadError(message) {
  elements.loadError.textContent = message;
  elements.loadError.hidden = false;
}

function currentMember() {
  return state.members.find((member) => member.memberRef === state.memberRef);
}

function renderMemberPicker() {
  const options = state.members.map((member) =>
    createElement("option", { text: `${member.fullName} (${member.memberRef})`, attributes: { value: member.memberRef } }),
  );
  elements.memberPicker.replaceChildren(...options);
  elements.memberPicker.value = state.memberRef;
}

function renderPlanDetails() {
  const member = currentMember();
  const plan = state.plans.find((candidate) => candidate.code === member?.planCode);
  if (!member || !plan) {
    elements.planDetails.textContent = "";
    return;
  }
  const notCovered = plan.excludedTreatments.length > 0 ? ` Not covered: ${plan.excludedTreatments.join(", ")}.` : "";
  elements.planDetails.replaceChildren(
    createElement("strong", { text: `${member.fullName}, ${plan.name} plan.` }),
    ` We pay up to ${formatPence(plan.perClaimLimitPence)} per claim.${notCovered}`,
  );
}

function renderTreatmentOptions() {
  const treatments = [...new Set(state.providers.map((provider) => provider.treatmentType))].sort();
  elements.treatment.replaceChildren(
    createElement("option", { text: "Choose a treatment", attributes: { value: "" } }),
    ...treatments.map((treatment) => createElement("option", { text: treatment, attributes: { value: treatment } })),
  );
}

function renderClinicOptions() {
  const treatment = elements.treatment.value;
  const clinics = state.providers.filter((provider) => !treatment || provider.treatmentType === treatment);
  elements.clinic.replaceChildren(
    createElement("option", { text: "Choose a clinic", attributes: { value: "" } }),
    ...clinics.map((provider) =>
      createElement("option", { text: `${provider.name}, ${provider.city}`, attributes: { value: String(provider.id) } }),
    ),
  );
  if (clinics.length === 1 && treatment) {
    elements.clinic.value = String(clinics[0].id);
  }
}

function renderClaims(claims) {
  const rows = claims.map((claim) => {
    const opener = createElement("button", {
      className: "link-button",
      text: claim.claimRef,
      attributes: { type: "button", "aria-controls": "claim-details" },
    });
    const row = createElement("tr", { attributes: { "data-claim-ref": claim.claimRef } }, [
      createElement("th", { attributes: { scope: "row" } }, [opener]),
      createElement("td", { text: claim.treatmentType }),
      createElement("td", { text: claim.providerName }),
      createElement("td", { className: "numeric", text: formatPence(claim.amountPence) }),
      createElement("td", { text: formatDate(claim.submittedOn) }),
      createElement("td", {}, [statusPill(claim.status, claim.statusLabel)]),
    ]);
    if (claim.claimRef === state.openClaimRef) row.classList.add("is-selected");
    return row;
  });
  elements.claimsBody.replaceChildren(...rows);
  elements.claimsEmpty.hidden = claims.length > 0;
}

async function loadClaims() {
  const { claims } = await getJson(`/api/claims?memberRef=${encodeURIComponent(state.memberRef)}`);
  renderClaims(claims);
}

function fact(term, description) {
  return createElement("div", { className: "facts__item" }, [
    createElement("dt", { text: term }),
    createElement("dd", {}, [description]),
  ]);
}

function renderDetails(claim, events) {
  elements.downloadError.hidden = true;
  const clinic = state.providers.find((provider) => provider.id === claim.providerId);
  const facts = [
    fact("Status", statusPill(claim.status, claim.statusLabel)),
    fact("Treatment", claim.treatmentType),
    fact("Clinic", clinic ? `${clinic.name}, ${clinic.city}` : claim.providerName),
    fact("Amount", formatPence(claim.amountPence)),
    fact("Submitted", formatDate(claim.submittedOn)),
    fact("Last updated", formatDate(claim.lastUpdatedOn)),
  ];
  if (claim.decisionOn) facts.push(fact("Decision made", formatDate(claim.decisionOn)));
  if (claim.notes) facts.push(fact("Your notes", claim.notes));

  const timeline = events.map((event) => {
    const time = createElement("time", { text: formatDate(event.occurredOn), attributes: { datetime: event.occurredOn } });
    const item = createElement("li", { className: "timeline__item" }, [
      createElement("div", { className: "timeline__header" }, [statusPill(event.status, event.statusLabel), time]),
    ]);
    if (event.note) item.append(createElement("p", { className: "timeline__note", text: event.note }));
    return item;
  });

  elements.detailsHeading.textContent = `Claim ${claim.claimRef}`;
  elements.detailsFacts.replaceChildren(...facts);
  elements.detailsTimeline.replaceChildren(...timeline);
}

function markSelectedRow() {
  for (const row of elements.claimsBody.querySelectorAll("tr")) {
    row.classList.toggle("is-selected", row.dataset.claimRef === state.openClaimRef);
  }
}

async function openClaim(claimRef, opener) {
  const result = await requestJson(`/api/claims/${encodeURIComponent(claimRef)}`);
  if (!result.ok) {
    showLoadError("Sorry, we could not open that claim. Please try again.");
    return;
  }
  state.openClaimRef = claimRef;
  state.lastOpener = opener;
  renderDetails(result.body.claim, result.body.events);
  markSelectedRow();
  elements.details.hidden = false;
  elements.details.scrollIntoView({ block: "nearest" });
  elements.detailsHeading.focus();
}

function closeDetails() {
  elements.details.hidden = true;
  state.openClaimRef = null;
  markSelectedRow();
  if (state.lastOpener && document.contains(state.lastOpener)) state.lastOpener.focus();
  state.lastOpener = null;
}

async function downloadSummary() {
  const claimRef = state.openClaimRef;
  if (!claimRef) return;
  elements.downloadSummary.disabled = true;
  elements.downloadError.hidden = true;
  try {
    const response = await fetch(`/api/claims/${encodeURIComponent(claimRef)}/summary`);
    if (!response.ok) {
      throw new Error("The summary could not be downloaded.");
    }
    const file = await response.blob();
    const url = URL.createObjectURL(file);
    const link = createElement("a", {
      attributes: { href: url, download: `${claimRef}-summary.txt` },
    });
    document.body.append(link);
    try {
      link.click();
    } finally {
      link.remove();
      URL.revokeObjectURL(url);
    }
  } catch {
    if (state.openClaimRef === claimRef) {
      elements.downloadError.textContent = "Sorry, we could not download your summary. Please try again.";
      elements.downloadError.hidden = false;
    }
  } finally {
    elements.downloadSummary.disabled = false;
  }
}

function clearFormMessages() {
  elements.formErrors.hidden = true;
  elements.formErrors.replaceChildren();
  elements.formSuccess.textContent = "";
}

function showFormErrors(messages) {
  elements.formErrors.replaceChildren(
    createElement("p", { className: "errors__title", text: "There is a problem" }),
    createElement("ul", {}, messages.map((message) => createElement("li", { text: message }))),
  );
  elements.formErrors.hidden = false;
}

async function submitClaim(event) {
  event.preventDefault();
  clearFormMessages();
  const submitButton = elements.form.querySelector("button[type=submit]");
  submitButton.disabled = true;
  try {
    const result = await requestJson("/api/claims", {
      method: "POST",
      body: JSON.stringify({
        memberRef: state.memberRef,
        treatmentType: elements.treatment.value,
        providerId: elements.clinic.value ? Number(elements.clinic.value) : null,
        amount: elements.amount.value,
        notes: elements.notes.value,
      }),
    });
    if (result.status === 201) {
      elements.form.reset();
      renderClinicOptions();
      elements.formSuccess.textContent = `Thanks. We have your claim ${result.body.claim.claimRef}.`;
      await loadClaims();
    } else if (Array.isArray(result.body.errors)) {
      showFormErrors(result.body.errors);
    } else {
      showFormErrors([result.body.error ?? "Sorry, something went wrong. Please try again."]);
    }
  } catch {
    showFormErrors(["Sorry, we could not send your claim. Check your connection and try again."]);
  } finally {
    submitButton.disabled = false;
  }
}

async function changeMember() {
  state.memberRef = elements.memberPicker.value;
  elements.details.hidden = true;
  state.openClaimRef = null;
  state.lastOpener = null;
  clearFormMessages();
  renderPlanDetails();
  try {
    await loadClaims();
  } catch {
    showLoadError("Sorry, we could not load the claims. Please try again.");
  }
}

function handleClaimsClick(event) {
  const row = event.target.closest("tr[data-claim-ref]");
  if (!row) return;
  const opener = row.querySelector(".link-button");
  openClaim(row.dataset.claimRef, opener).catch(() => showLoadError("Sorry, we could not open that claim. Please try again."));
}

async function start() {
  elements.memberPicker.addEventListener("change", changeMember);
  elements.claimsBody.addEventListener("click", handleClaimsClick);
  elements.closeDetails.addEventListener("click", closeDetails);
  elements.downloadSummary.addEventListener("click", downloadSummary);
  elements.details.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeDetails();
  });
  elements.treatment.addEventListener("change", renderClinicOptions);
  elements.form.addEventListener("submit", submitClaim);

  try {
    const [plans, providers, members] = await Promise.all([
      getJson("/api/plans"),
      getJson("/api/providers"),
      getJson("/api/members"),
    ]);
    state.plans = plans.plans;
    state.providers = providers.providers;
    state.members = members.members;
    if (!state.members.some((member) => member.memberRef === state.memberRef)) {
      state.memberRef = state.members[0]?.memberRef ?? "";
    }
    renderMemberPicker();
    renderPlanDetails();
    renderTreatmentOptions();
    renderClinicOptions();
    await loadClaims();
  } catch {
    showLoadError("Sorry, we could not load your claims. Please try again later.");
  }
}

start();
