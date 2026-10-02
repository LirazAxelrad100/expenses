const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

function formatMoney(n) {
  return "€" + Number(n).toFixed(2);
}

function monthLabel(ym) {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleString("en-US", { month: "long", year: "numeric" });
}

function nextMonthStr(ym) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, m, 1);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-01";
}

let monthExpenses = [];
let activeBucket = null;

async function loadMonth(ym) {
  document.getElementById("monthTitle").textContent = monthLabel(ym);
  history.replaceState(null, "", "?month=" + ym);

  const { data, error } = await db
    .from("expenses")
    .select("*, buckets(name)")
    .gte("expense_date", ym + "-01")
    .lt("expense_date", nextMonthStr(ym))
    .order("expense_date", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) return console.error(error);

  const total = data.reduce((sum, e) => sum + Number(e.amount), 0);
  document.getElementById("monthTotal").textContent = formatMoney(total);

  monthExpenses = data;
  activeBucket = null;
  renderBreakdown();
  renderExpenseList();
}

function renderBreakdown() {
  const byBucket = {};
  monthExpenses.forEach(e => {
    const name = e.buckets ? e.buckets.name : "Other";
    byBucket[name] = (byBucket[name] || 0) + Number(e.amount);
  });

  const breakdownList = document.getElementById("breakdownList");
  breakdownList.innerHTML = Object.entries(byBucket)
    .sort((a, b) => b[1] - a[1])
    .map(([name, amount]) => `
      <li>
        <button type="button" class="bucketFilterBtn${name === activeBucket ? " active" : ""}" data-name="${name}">${name}</button>
        <span>${formatMoney(amount)}</span>
      </li>
    `)
    .join("") || "<li>No expenses this month</li>";

  breakdownList.querySelectorAll(".bucketFilterBtn").forEach(btn => {
    btn.addEventListener("click", () => {
      activeBucket = activeBucket === btn.dataset.name ? null : btn.dataset.name;
      renderBreakdown();
      renderExpenseList();
    });
  });
}

function renderExpenseList() {
  document.getElementById("expensesHeading").textContent = activeBucket || "All expenses";
  document.getElementById("clearFilterBtn").style.display = activeBucket ? "inline" : "none";

  const toShow = activeBucket
    ? monthExpenses.filter(e => (e.buckets ? e.buckets.name : "Other") === activeBucket)
    : monthExpenses;

  document.getElementById("expenseList").innerHTML = toShow.map(e => {
    const bucketName = e.buckets ? e.buckets.name : "Other";
    const title = e.item || bucketName;
    const meta = [e.expense_date, bucketName, e.place, e.notes].filter(Boolean).join(" · ");
    return `
    <li>
      <span>
        ${title}
        ${meta ? `<div class="meta">${meta}</div>` : ""}
      </span>
      <span>${formatMoney(e.amount)}</span>
    </li>
  `;
  }).join("") || "<li>No expenses this month</li>";
}

document.getElementById("clearFilterBtn").addEventListener("click", () => {
  activeBucket = null;
  renderBreakdown();
  renderExpenseList();
});

async function init() {
  const { data, error } = await db.from("expenses").select("expense_date");
  if (error) return console.error(error);

  const months = [...new Set(data.map(e => e.expense_date.slice(0, 7)))].sort().reverse();
  const select = document.getElementById("monthSelect");

  if (months.length === 0) {
    document.getElementById("monthTitle").textContent = "No expenses logged yet";
    select.style.display = "none";
    return;
  }

  select.innerHTML = months.map(m => `<option value="${m}">${monthLabel(m)}</option>`).join("");

  const requested = new URLSearchParams(location.search).get("month");
  select.value = months.includes(requested) ? requested : months[0];

  select.addEventListener("change", (e) => loadMonth(e.target.value));

  await loadMonth(select.value);
}

init();
