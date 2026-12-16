'use client';

import { api } from "@/lib/api";
import type { UserResponse } from "@/types/User";
import { ApiException } from "@/utils/exceptions/ApiException";
import { Plus, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import UserForm from "./UserForm";

export function UserTable() {
  const [users, setUsers] = useState<UserResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [formOpen, setFormOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  async function changeStatus(user: UserResponse) {
    if (user.is_active && !window.confirm(`Deactivate ${user.email}? They will lose access immediately.`)) return;
    setPendingId(user.id);
    setNotice("");
    try {
      await api.users.setActive(user.id, !user.is_active);
      setUsers(rows => rows.map(row => row.id === user.id
        ? { ...row, is_active: !user.is_active }
        : row));
      setNotice(`${user.email} is now ${user.is_active ? "inactive" : "active"}.`);
    } catch (err) {
      setError(err instanceof ApiException ? err.message : "Could not update employee status.");
    } finally {
      setPendingId(null);
    }
  }

  function refreshUsers() {
    setNotice("");
    setError(null);
    setLoading(true);
    setRefreshKey(key => key + 1);
  }

  useEffect(() => {
    if (formOpen) dialog.current?.showModal();
  }, [formOpen]);

  useEffect(() => {
    let isActive = true;

    async function loadUsers() {
      try {
        const response = await api.users.getAll();
        if (isActive) {
          setUsers(response.data);
        }
      } catch (err) {
        if (isActive) {
          setError(
            err instanceof ApiException ? err.message : "Failed to load users"
          );
        }
      } finally {
        if (isActive) {
          setLoading(false);
        }
      }
    }

    loadUsers();

    return () => {
      isActive = false;
    };
  }, [refreshKey]);

  return (
    <section className="min-w-0 flex-1 rounded-2xl border border-gray-700 bg-gray-800/40 p-6 sm:p-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold text-white">Users</h1>
        <button
          type="button"
          aria-haspopup="dialog"
          disabled={pendingId !== null}
          onClick={() => setFormOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg border border-gray-600 px-3 py-2 text-sm text-gray-200 hover:border-blue-400 hover:text-white focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <Plus aria-hidden="true" className="size-5" />
          Add employee
        </button>
      </div>
      <dialog
        ref={dialog}
        aria-labelledby="add-employee-title"
        onClose={() => setFormOpen(false)}
        className="m-auto max-h-[calc(100%-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl border border-gray-700 bg-gray-800 p-6 text-white shadow-2xl backdrop:bg-black/70"
      >
        <div className="mb-5 flex items-center justify-between gap-4">
          <h2 id="add-employee-title" className="text-lg font-semibold">Add employee</h2>
          <button
            type="button"
            aria-label="Close employee form"
            onClick={() => dialog.current?.close()}
            className="rounded-lg border border-gray-600 p-2 hover:border-blue-400 focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>
        {formOpen && <UserForm onCreated={refreshUsers} />}
      </dialog>
      <p role="status" className="text-sm text-green-300">{notice}</p>
      {error && (
        <p role="alert" className="mb-4 text-sm text-red-400">
          {error}
          <button type="button" className="ml-3 underline" onClick={refreshUsers}>
            Retry loading users
          </button>
        </p>
      )}
      {loading ? (
        <p role="status" className="text-gray-400">
          Loading users...
        </p>
      ) : users.length === 0 ? (
        !error &&
        <p className="text-gray-400">No employees to show. <Link href="/products" className="underline">View products</Link></p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm text-gray-300">
            <thead>
              <tr className="border-b border-gray-700 text-xs uppercase tracking-wide text-gray-400">
                <th scope="col" className="px-4 py-3">Name</th>
                <th scope="col" className="px-4 py-3">Email</th>
                <th scope="col" className="px-4 py-3">Role</th>
                <th scope="col" className="px-4 py-3">Verification</th>
                <th scope="col" className="px-4 py-3">Status</th>
                <th scope="col" className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id} className="border-b border-gray-700/70">
                  <td className="px-4 py-3 font-medium text-white">{user.name}</td>
                  <td className="px-4 py-3">{user.email}</td>
                  <td className="px-4 py-3">{user.role}</td>
                  <td className="px-4 py-3">
                    {user.is_verified ? "Verified" : "Not verified"}
                  </td>
                  <td className="px-4 py-3">{user.is_active ? "Active" : "Inactive"}</td>
                  <td className="px-4 py-3">
                    {user.role === "EMPLOYEE" && (
                      <button
                        type="button"
                        disabled={pendingId !== null || !!error}
                        onClick={() => changeStatus(user)}
                        aria-label={`${user.is_active ? "Deactivate" : "Activate"} ${user.email}`}
                        className="rounded-lg border border-gray-600 px-3 py-2 hover:border-blue-400 focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50"
                      >
                        {pendingId === user.id ? "Updating…" : user.is_active ? "Deactivate" : "Activate"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default UserTable;
