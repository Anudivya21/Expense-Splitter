import { useState, useEffect } from 'react';
import { api } from './api';
import './App.css';

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('token') || '');
  const [isSignup, setIsSignup] = useState(false);
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '' });
  const [authError, setAuthError] = useState('');

  const [groups, setGroups] = useState([]);
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [newGroupName, setNewGroupName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');

  const [expenses, setExpenses] = useState([]);
  const [balances, setBalances] = useState([]);
  const [settlements, setSettlements] = useState([]);
  const [expenseForm, setExpenseForm] = useState({
    description: '',
    amount: '',
    split_type: 'equal',
  });
  const [statusMsg, setStatusMsg] = useState('');
  const [isError, setIsError] = useState(false);

  const showStatus = (msg, error = false) => {
    setStatusMsg(msg);
    setIsError(error);
  };

  useEffect(() => {
    if (token) {
      loadGroups();
    }
  }, [token]);

  useEffect(() => {
    if (selectedGroup) {
      loadGroupDetails(selectedGroup.id);
    }
  }, [selectedGroup]);

  const loadGroups = async () => {
    try {
      const data = await api.getGroups();
      setGroups(data.groups || []);
      if (data.groups?.length && !selectedGroup) {
        setSelectedGroup(data.groups[0]);
      }
    } catch (err) {
      showStatus(err.message, true);
    }
  };

  const loadGroupDetails = async (groupId) => {
    try {
      const [expData, balData] = await Promise.all([
        api.getExpenses(groupId),
        api.getBalances(groupId),
      ]);
      setExpenses(expData.expenses || []);
      setBalances(balData.balances || []);
      setSettlements(balData.settlements || []);
    } catch (err) {
      showStatus(err.message, true);
    }
  };

  const handleAuth = async (e) => {
    e.preventDefault();
    setAuthError('');
    try {
      const data = isSignup
        ? await api.signup(authForm)
        : await api.login({ email: authForm.email, password: authForm.password });

      if (data.token) {
        localStorage.setItem('token', data.token);
        setToken(data.token);
      } else if (isSignup) {
        setIsSignup(false);
        setAuthError('Account created! Please log in.');
      }
    } catch (err) {
      setAuthError(err.message);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    setToken('');
    setGroups([]);
    setSelectedGroup(null);
    setExpenses([]);
    setBalances([]);
    setSettlements([]);
    setStatusMsg('');
  };

  const handleCreateGroup = async (e) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    try {
      await api.createGroup(newGroupName.trim());
      setNewGroupName('');
      showStatus('Group created!');
      loadGroups();
    } catch (err) {
      showStatus(err.message, true);
    }
  };

  const handleAddMember = async (e) => {
    e.preventDefault();
    if (!memberEmail.trim() || !selectedGroup) return;
    try {
      await api.addMember(selectedGroup.id, memberEmail.trim());
      setMemberEmail('');
      showStatus('Member added!');
      loadGroupDetails(selectedGroup.id);
    } catch (err) {
      showStatus(err.message, true);
    }
  };

  const handleAddExpense = async (e) => {
    e.preventDefault();
    if (!selectedGroup || !expenseForm.description || !expenseForm.amount) return;
    try {
      await api.addExpense({
        group_id: selectedGroup.id,
        description: expenseForm.description,
        amount: Number(expenseForm.amount),
        split_type: expenseForm.split_type,
      });
      setExpenseForm({ description: '', amount: '', split_type: 'equal' });
      showStatus('Expense added!');
      loadGroupDetails(selectedGroup.id);
    } catch (err) {
      showStatus(err.message, true);
    }
  };

  const handleSettle = async (s) => {
    try {
      await api.settleUp({
        group_id: selectedGroup.id,
        from_user_id: s.from_user_id,
        to_user_id: s.to_user_id,
        amount: s.amount,
      });
      showStatus(`Settled ₹${s.amount}!`);
      loadGroupDetails(selectedGroup.id);
    } catch (err) {
      showStatus(err.message, true);
    }
  };

  const totalSpent = expenses.reduce((sum, exp) => sum + Number(exp.amount || 0), 0);
  const myBalance = balances[0] || { total_paid: 0, net_balance: 0 };

  if (!token) {
    return (
      <div className="auth-wrapper">
        <div className="auth-card">
          <h2>{isSignup ? 'Create Account' : 'Expense Splitter'}</h2>
          <p className="auth-subtitle">
            {isSignup ? 'Sign up to start splitting expenses.' : 'Sign in to manage your groups.'}
          </p>
          <form onSubmit={handleAuth} className="auth-form">
            {isSignup && (
              <input
                placeholder="Full name"
                value={authForm.name}
                onChange={(e) => setAuthForm({ ...authForm, name: e.target.value })}
                required
              />
            )}
            <input
              type="email"
              placeholder="Email address"
              value={authForm.email}
              onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
              required
            />
            <input
              type="password"
              placeholder="Password"
              value={authForm.password}
              onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
              required
            />
            <button type="submit" className="btn-primary">
              {isSignup ? 'Sign Up' : 'Login'}
            </button>
          </form>
          {authError && <p className="error-text">{authError}</p>}
          <button
            className="link-btn"
            onClick={() => {
              setIsSignup(!isSignup);
              setAuthError('');
            }}
          >
            {isSignup ? 'Already have an account? Login' : 'New here? Create an account'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          Expense Splitter <span className="brand-badge">v1.0</span>
        </div>
        <button className="btn-outline" onClick={handleLogout}>
          Logout
        </button>
      </header>

      <div className="layout">
        <aside className="sidebar">
          <p className="sidebar-title">Your Groups</p>
          <div className="group-list">
            {groups.map((g) => (
              <button
                key={g.id}
                className={`group-item ${selectedGroup?.id === g.id ? 'active' : ''}`}
                onClick={() => {
                  setSelectedGroup(g);
                  setStatusMsg('');
                }}
              >
                {g.name}
              </button>
            ))}
          </div>

          <form onSubmit={handleCreateGroup} className="create-group-form">
            <input
              placeholder="New group..."
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
            />
            <button type="submit" className="btn-outline">
              Create
            </button>
          </form>
        </aside>

        <main className="main">
          {statusMsg && (
            <div className={`status-banner ${isError ? 'error' : ''}`}>
              <span>{statusMsg}</span>
              <button className="link-btn" style={{ marginTop: 0 }} onClick={() => setStatusMsg('')}>
                Dismiss
              </button>
            </div>
          )}

          {!selectedGroup ? (
            <p className="empty-state">Create or select a group from the left sidebar.</p>
          ) : (
            <>
              <div className="main-header">
                <div>
                  <h2>{selectedGroup.name}</h2>
                  <p>{balances.length} member{balances.length !== 1 ? 's' : ''}</p>
                </div>

                <form onSubmit={handleAddMember} className="add-member-form">
                  <input
                    type="email"
                    placeholder="Add member by email"
                    value={memberEmail}
                    onChange={(e) => setMemberEmail(e.target.value)}
                  />
                  <button type="submit" className="btn-outline">
                    Add
                  </button>
                </form>
              </div>

              <div className="summary-grid">
                <div className="summary-card">
                  <div className="summary-label">Total Spent</div>
                  <div className="summary-value">₹{totalSpent.toFixed(0)}</div>
                </div>
                <div className="summary-card">
                  <div className="summary-label">Total Paid ({myBalance.name || 'You'})</div>
                  <div className="summary-value">₹{Number(myBalance.total_paid || 0).toFixed(0)}</div>
                </div>
                <div className="summary-card">
                  <div className="summary-label">Net Balance</div>
                  <div
                    className={`summary-value ${
                      myBalance.net_balance >= 0 ? 'positive' : 'negative'
                    }`}
                  >
                    {myBalance.net_balance >= 0
                      ? `+₹${myBalance.net_balance}`
                      : `-₹${-myBalance.net_balance}`}
                  </div>
                </div>
              </div>

              <div className="content-grid">
                <div className="stack">
                  <section className="card">
                    <h3>Add New Expense</h3>
                    <form onSubmit={handleAddExpense} className="expense-form">
                      <input
                        placeholder="Description (e.g. Dinner)"
                        value={expenseForm.description}
                        onChange={(e) =>
                          setExpenseForm({ ...expenseForm, description: e.target.value })
                        }
                      />
                      <input
                        type="number"
                        step="0.01"
                        placeholder="Amount (₹)"
                        value={expenseForm.amount}
                        onChange={(e) =>
                          setExpenseForm({ ...expenseForm, amount: e.target.value })
                        }
                      />
                      <select
                        value={expenseForm.split_type}
                        onChange={(e) =>
                          setExpenseForm({ ...expenseForm, split_type: e.target.value })
                        }
                      >
                        <option value="equal">Equal split</option>
                      </select>
                      <button type="submit" className="btn-primary">
                        Add Expense
                      </button>
                    </form>
                  </section>

                  <section className="card">
                    <h3>Expense History</h3>
                    {expenses.length === 0 ? (
                      <p className="empty-state">No expenses added yet.</p>
                    ) : (
                      <div className="list">
                        {expenses.map((exp) => (
                          <div key={exp.id} className="list-row">
                            <div>
                              <div className="row-title">{exp.description}</div>
                              <div className="row-meta">Split: {exp.split_type}</div>
                            </div>
                            <div className="row-title">₹{exp.amount}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>

                <div className="stack">
                  <section className="card">
                    <h3>Group Balances</h3>
                    <div className="list">
                      {balances.map((b) => (
                        <div key={b.user_id} className="list-row">
                          <div>
                            <div className="row-title">{b.name}</div>
                            <div className="row-meta">
                              Paid ₹{b.total_paid} · Owed ₹{b.total_owed}
                            </div>
                          </div>
                          <div
                            className={b.net_balance >= 0 ? 'amount-positive' : 'amount-negative'}
                          >
                            {b.net_balance >= 0
                              ? `+₹${b.net_balance}`
                              : `-₹${-b.net_balance}`}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="card">
                    <h3>Suggested Settlements</h3>
                    {settlements.length === 0 ? (
                      <p className="empty-state">All settled up!</p>
                    ) : (
                      <div className="list">
                        {settlements.map((s, idx) => (
                          <div key={idx} className="list-row">
                            <div className="row-title">
                              {s.from_name} owes {s.to_name} · ₹{s.amount}
                            </div>
                            <button className="btn-outline" onClick={() => handleSettle(s)}>
                              Settle Up
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}