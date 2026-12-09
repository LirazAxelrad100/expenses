const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let buckets = [];
let recentExpenses = [];
let editingId = null;
let bucketOptionsHtml = "";
let recentExpanded = false;
const RECENT_PAGE_SIZE = 10;

function formatMoney(n, currency) {
  if (currency === "INR") {
    return "₹" + Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 });
  }
  return "€" + Number(n).toFixed(2);
}

// --- Rupee support (trip to India) ---
// Expenses are always stored in euros in `amount`. For rupee entries we also keep
// original_amount / original_currency / exchange_rate (₹ per 1 €).
const TRIP_START = "2027-01-01";
const TRIP_END = "2027-03-23";
const rateCache = {};

function defaultCurrencyFor(dateStr) {
  return dateStr >= TRIP_START && dateStr <= TRIP_END ? "INR" : "EUR";
}

function getMyRate() {
  try {
    const v = parseFloat(localStorage.getItem("inrPerEur"));
    return v > 0 ? v : null;
  } catch (e) {
    return null;
  }
}

// Returns ₹ per 1 €: Liraz's own rate if she set one, else the ECB rate for that date.
async function getInrPerEur(dateStr) {
  const mine = getMyRate();
  if (mine) return mine;
  const day = dateStr > todayStr() ? "latest" : dateStr;
  if (rateCache[day]) return rateCache[day];
  const res = await fetch(`https://api.frankfurter.dev/v1/${day}?base=EUR&symbols=INR`);
  if (!res.ok) throw new Error("rate lookup failed");
  const data = await res.json();
  const rate = data.rates && data.rates.INR;
  if (!rate) throw new Error("no INR rate returned");
  rateCache[day] = rate;
  return rate;
}

function toEur(originalAmount, rate) {
  return Math.round((Number(originalAmount) / rate) * 100) / 100;
}

function applyDefaultCurrency() {
  document.getElementById("currency").value = defaultCurrencyFor(document.getElementById("date").value);
}

function renderRateSettings() {
  const mine = getMyRate();
  document.getElementById("rateInfo").textContent = mine
    ? `Using your rate: 1 € = ${mine} ₹`
    : "Using the daily ECB rate. Set your own if you exchange cash.";
  document.getElementById("clearRateBtn").style.display = mine ? "block" : "none";
  document.getElementById("myRate").value = mine || "";
}

document.getElementById("rateForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const v = parseFloat(document.getElementById("myRate").value);
  if (!(v > 0)) return;
  try { localStorage.setItem("inrPerEur", String(v)); } catch (err) { alert("Couldn't save the rate on this device."); }
  renderRateSettings();
});

document.getElementById("clearRateBtn").addEventListener("click", () => {
  try { localStorage.removeItem("inrPerEur"); } catch (err) {}
  renderRateSettings();
});

function todayStr() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

function startOfMonthStr() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-01";
}

async function loadBuckets() {
  const { data, error } = await db.from("buckets").select("*").order("name");
  if (error) return console.error(error);
  buckets = data;

  bucketOptionsHtml = `<option value="" disabled selected>Select</option>` +
    buckets.map(b => `<option value="${b.id}">${b.name}</option>`).join("");

  document.getElementById("bucket").innerHTML = bucketOptionsHtml;

  const bucketList = document.getElementById("bucketList");
  bucketList.innerHTML = buckets.map(b => `
    <li>
      ${b.name}
      <button data-id="${b.id}" class="editBucket">edit</button>
      <button data-id="${b.id}" class="deleteBucket">delete</button>
    </li>
  `).join("");

  bucketList.querySelectorAll(".editBucket").forEach(btn => {
    btn.addEventListener("click", () => renameBucket(btn.dataset.id));
  });
  bucketList.querySelectorAll(".deleteBucket").forEach(btn => {
    btn.addEventListener("click", () => deleteBucket(btn.dataset.id));
  });
}

async function renameBucket(id) {
  const bucket = buckets.find(b => b.id === id);
  if (!bucket) return;
  const name = prompt("Rename bucket:", bucket.name);
  if (name === null) return;
  const trimmed = name.trim();
  if (!trimmed || trimmed === bucket.name) return;

  const { error } = await db.from("buckets").update({ name: trimmed }).eq("id", id);
  if (error) {
    console.error(error);
    alert("Couldn't rename this bucket: " + error.message);
    return;
  }
  await loadBuckets();
}

async function deleteBucket(id) {
  if (!confirm("Delete this bucket? Expenses already logged under it will keep it as an unnamed bucket.")) return;
  const { error } = await db.from("buckets").delete().eq("id", id);
  if (error) {
    console.error(error);
    alert("Couldn't delete this bucket: " + error.message);
    return;
  }
  await loadBuckets();
}

document.getElementById("addBucketForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = document.getElementById("newBucketName").value.trim();
  if (!name) return;
  const { error } = await db.from("buckets").insert({ name });
  if (error) return console.error(error);
  document.getElementById("newBucketName").value = "";
  await loadBuckets();
});

async function loadExpenses() {
  const { data: monthData, error: monthError } = await db
    .from("expenses")
    .select("*, buckets(name)")
    .gte("expense_date", startOfMonthStr())
    .order("expense_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (monthError) return console.error(monthError);

  const total = monthData.reduce((sum, e) => sum + Number(e.amount), 0);
  document.getElementById("monthTotal").textContent = formatMoney(total);

  const byBucket = {};
  monthData.forEach(e => {
    const key = e.bucket_id || "null";
    const name = e.buckets ? e.buckets.name : "Other";
    byBucket[key] = byBucket[key] || { name, amount: 0 };
    byBucket[key].amount += Number(e.amount);
  });
  const breakdownList = document.getElementById("breakdownList");
  breakdownList.innerHTML = Object.entries(byBucket)
    .sort((a, b) => b[1].amount - a[1].amount)
    .map(([id, { name, amount }]) => `<li><a href="category.html?bucket=${id}">${name}</a><span>${formatMoney(amount)}</span></li>`)
    .join("") || "<li>No expenses yet this month</li>";

  recentExpenses = monthData;
  recentExpanded = false;
  renderRecentList();
}

function renderRecentList() {
  const toShow = recentExpanded ? recentExpenses : recentExpenses.slice(0, RECENT_PAGE_SIZE);

  const recentList = document.getElementById("recentList");
  recentList.innerHTML = toShow.map(e => {
    const bucketName = e.buckets ? e.buckets.name : "Other";
    const title = e.item || bucketName;
    const original = e.original_currency === "INR" ? formatMoney(e.original_amount, "INR") : null;
    const meta = [e.expense_date, bucketName, e.place, e.notes, original].filter(Boolean).join(" · ");
    return `
    <li>
      <span>
        ${title}
        ${meta ? `<div class="meta">${meta}</div>` : ""}
      </span>
      <span>
        ${formatMoney(e.amount)}
        <button data-id="${e.id}" class="editExpense">edit</button>
        <button data-id="${e.id}" class="deleteExpense" title="Delete">🗑</button>
      </span>
    </li>
  `;
  }).join("") || "<li>No expenses yet this month</li>";

  recentList.querySelectorAll(".editExpense").forEach(btn => {
    btn.addEventListener("click", () => startEdit(btn.dataset.id));
  });
  recentList.querySelectorAll(".deleteExpense").forEach(btn => {
    btn.addEventListener("click", () => deleteExpense(btn.dataset.id));
  });

  const showMoreBtn = document.getElementById("showMoreExpenses");
  if (recentExpenses.length > RECENT_PAGE_SIZE) {
    showMoreBtn.style.display = "block";
    showMoreBtn.textContent = recentExpanded ? "Show less" : `Show ${recentExpenses.length - RECENT_PAGE_SIZE} more`;
  } else {
    showMoreBtn.style.display = "none";
  }
}

document.getElementById("showMoreExpenses").addEventListener("click", () => {
  recentExpanded = !recentExpanded;
  renderRecentList();
});

async function deleteExpense(id) {
  if (!confirm("Delete this expense?")) return;
  const { error } = await db.from("expenses").delete().eq("id", id);
  if (error) return console.error(error);
  if (editingId === id) stopEditing();
  await loadExpenses();
}

function startEdit(id) {
  const expense = recentExpenses.find(e => e.id === id);
  if (!expense) return;

  editingId = id;
  setSplitMode(false);
  const isInr = expense.original_currency === "INR";
  document.getElementById("currency").value = isInr ? "INR" : "EUR";
  document.getElementById("amount").value = isInr ? expense.original_amount : expense.amount;
  document.getElementById("date").value = expense.expense_date || todayStr();
  document.getElementById("item").value = expense.item || "";
  document.getElementById("bucket").value = expense.bucket_id || "";
  document.getElementById("place").value = expense.place || "";
  document.getElementById("notes").value = expense.notes || "";

  document.getElementById("submitBtn").textContent = "Save changes";
  document.getElementById("cancelEditBtn").style.display = "inline-block";
  document.getElementById("amount").scrollIntoView({ behavior: "smooth" });
}

function setSplitMode(isSplit) {
  document.getElementById("splitToggle").checked = isSplit;
  document.getElementById("splitRows").style.display = isSplit ? "flex" : "none";
  document.getElementById("addSplitRowBtn").style.display = isSplit ? "inline-block" : "none";
  document.getElementById("splitRows").innerHTML = "";
}

function addSplitRow() {
  const row = document.createElement("div");
  row.className = "splitRow";
  row.innerHTML = `
    <input type="number" step="0.01" min="0" placeholder="Amount" class="splitAmount">
    <select class="splitBucket">${bucketOptionsHtml}</select>
    <button type="button" class="removeSplitRow">×</button>
  `;
  row.querySelector(".removeSplitRow").addEventListener("click", () => row.remove());
  document.getElementById("splitRows").appendChild(row);
}

document.getElementById("splitToggle").addEventListener("change", (e) => setSplitMode(e.target.checked));
document.getElementById("addSplitRowBtn").addEventListener("click", addSplitRow);

function stopEditing() {
  editingId = null;
  document.getElementById("expenseForm").reset();
  document.getElementById("date").value = todayStr();
  applyDefaultCurrency();
  document.getElementById("submitBtn").textContent = "Add expense";
  document.getElementById("cancelEditBtn").style.display = "none";
  setSplitMode(false);
}

document.getElementById("cancelEditBtn").addEventListener("click", stopEditing);

document.getElementById("expenseForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const item = document.getElementById("item").value.trim() || null;
  const place = document.getElementById("place").value.trim();
  const notes = document.getElementById("notes").value.trim();
  const isSplit = document.getElementById("splitToggle").checked;

  const expenseDate = document.getElementById("date").value;
  const currency = document.getElementById("currency").value;
  const editedExpense = editingId ? recentExpenses.find(x => x.id === editingId) : null;
  const wasInr = editedExpense && editedExpense.original_currency === "INR";

  const firstRow = {
    amount: document.getElementById("amount").value,
    item,
    bucket_id: document.getElementById("bucket").value,
    place: place || null,
    notes: notes || null,
    expense_date: expenseDate
  };

  const extraRows = isSplit ? [...document.querySelectorAll(".splitRow")].map(row => ({
    amount: row.querySelector(".splitAmount").value,
    bucket_id: row.querySelector(".splitBucket").value,
    item, place: place || null, notes: notes || null,
    expense_date: expenseDate
  })) : [];
  const allRows = [firstRow, ...extraRows];

  if (isSplit && allRows.some(r => !r.amount || !r.bucket_id)) {
    alert("Fill in an amount and a bucket for each row.");
    return;
  }

  if (currency === "INR") {
    let rate;
    try {
      // Editing an existing rupee entry keeps its original rate, so fixing a typo doesn't shift the euro value.
      rate = wasInr && !isSplit ? Number(editedExpense.exchange_rate) : await getInrPerEur(expenseDate);
    } catch (err) {
      console.error(err);
      alert("Couldn't get the exchange rate. Check your connection, or set your own rate under \"Rupee rate\".");
      return;
    }
    allRows.forEach(r => {
      r.original_amount = r.amount;
      r.original_currency = "INR";
      r.exchange_rate = rate;
      r.amount = toEur(r.original_amount, rate);
    });
  } else if (wasInr) {
    // switched an old rupee entry back to euros
    firstRow.original_amount = null;
    firstRow.original_currency = null;
    firstRow.exchange_rate = null;
  }

  let error;

  if (isSplit) {
    ({ error } = await db.from("expenses").insert(allRows));
  } else {
    ({ error } = editingId
      ? await db.from("expenses").update(firstRow).eq("id", editingId)
      : await db.from("expenses").insert(firstRow));
  }

  if (error) return console.error(error);

  stopEditing();
  await loadExpenses();
});

document.getElementById("date").addEventListener("change", () => {
  if (!editingId) applyDefaultCurrency();
});

(async function init() {
  document.getElementById("date").value = todayStr();
  applyDefaultCurrency();
  renderRateSettings();
  await loadBuckets();
  await loadExpenses();
})();
