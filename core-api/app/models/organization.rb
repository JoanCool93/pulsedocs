class Organization < ApplicationRecord
  has_many :users, dependent: :destroy
  has_many :documents, dependent: :destroy

  validates :name, :slug, presence: true
  validates :slug, uniqueness: true
end