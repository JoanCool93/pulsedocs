class DocumentChunk < ApplicationRecord
  belongs_to :document

  validates :chunk_index, :content, presence: true
end
