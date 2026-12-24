class Document < ApplicationRecord
  belongs_to :organization
  has_many :document_chunks, dependent: :destroy

  enum :status, { pending: "pending", processing: "processing", ready: "ready", failed: "failed" }, default: :pending

  validates :title, :content, presence: true
end
